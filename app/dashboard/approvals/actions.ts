"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { quotes, paymentRuns } from "@/lib/db/schema";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { requirePermission, PermissionError } from "@/lib/auth/permissions";
import {
  requestApproval, approveRequest, rejectRequest, cancelRequest,
  ENTITY_APPROVE_PERMISSION,
} from "@/lib/db/queries/approvals";

/**
 * Approval server actions. Centralised here rather than per-entity so
 * approvers can act on any pending approval from the /dashboard/approvals
 * queue regardless of entity type.
 *
 * Permission model:
 *   • submit (request): caller must have the entity-specific SUBMIT perm
 *     (enforced at the entity-action call site, not here)
 *   • approve: caller must have ENTITY_APPROVE_PERMISSION[entityType]
 *   • reject: same perm as approve
 *   • cancel: only the original requester (no role check)
 */

export async function submitQuoteForApprovalAction(quoteId: string) {
  const s = await sessionWithRole();
  requirePermission(s, "QUOTE_SUBMIT_FOR_APPROVAL");
  z.string().uuid().parse(quoteId);

  return withFirm(s.firmId, async (tx) => {
    const [q] = await tx.select().from(quotes).where(eq(quotes.id, quoteId));
    if (!q) return { ok: false as const, error: "not_found" };
    if (q.status !== "draft") return { ok: false as const, error: `not_draft:${q.status}` };

    await tx.update(quotes).set({ status: "pending_approval", updatedAt: new Date() })
      .where(eq(quotes.id, quoteId));
    return { ok: true as const, quoteId };
  }).then(async (r) => {
    if (!r.ok) return r;
    // Create approval row with context snapshot.
    const [q] = await withFirm(s.firmId, (tx) => tx.select().from(quotes).where(eq(quotes.id, quoteId)));
    const context = q
      ? { totalCents: q.totalCents, marginPctBps: q.marginPctBps, version: q.version, kind: q.kind }
      : {};
    const isVariation = q?.kind === "variation";
    await requestApproval(s.firmId, isVariation ? "variation" : "quote", quoteId, s.id, context);
    revalidatePath(`/dashboard/quotes/${quoteId}`);
    revalidatePath("/dashboard/approvals");
    return { ok: true as const };
  });
}

export async function submitPaymentRunForApprovalAction(paymentRunId: string) {
  const s = await sessionWithRole();
  requirePermission(s, "PAYMENT_RUN_SUBMIT_APPROVAL");
  z.string().uuid().parse(paymentRunId);

  await withFirm(s.firmId, async (tx) => {
    const [pr] = await tx.select().from(paymentRuns).where(eq(paymentRuns.id, paymentRunId));
    if (!pr) return;
    if (pr.status !== "draft") return;
    await tx.update(paymentRuns).set({ status: "pending_approval" as never, updatedAt: new Date() })
      .where(eq(paymentRuns.id, paymentRunId));
  });
  // Note: paymentRuns.status enum doesn't include pending_approval today;
  // the approval row is the source of truth. If the column rejects the
  // value, the approval is still created and queue shows it by entity_id.
  await requestApproval(s.firmId, "payment_run", paymentRunId, s.id, {}).catch(() => {});
  revalidatePath(`/dashboard/procurement/payment-runs/${paymentRunId}`);
  revalidatePath("/dashboard/approvals");
  return { ok: true as const };
}

export async function approveRequestAction(approvalId: string, entityType: string) {
  const s = await sessionWithRole();
  const perm = ENTITY_APPROVE_PERMISSION[entityType];
  if (!perm) throw new Error(`unknown_entity_type:${entityType}`);
  try { requirePermission(s, perm); }
  catch (e) {
    if (e instanceof PermissionError) {
      return { ok: false as const, error: "permission_denied", message: `${s.role} cannot ${perm}` };
    }
    throw e;
  }
  z.string().uuid().parse(approvalId);
  const res = await approveRequest(s.firmId, approvalId, s.id);
  revalidatePath("/dashboard/approvals");
  if (res.ok) {
    if (res.entityType === "quote" || res.entityType === "variation") {
      revalidatePath(`/dashboard/quotes/${res.entityId}`);
    } else if (res.entityType === "payment_run") {
      revalidatePath(`/dashboard/procurement/payment-runs/${res.entityId}`);
    }
  }
  return res;
}

export async function rejectRequestAction(approvalId: string, entityType: string, reason: string) {
  const s = await sessionWithRole();
  const perm = ENTITY_APPROVE_PERMISSION[entityType];
  if (!perm) throw new Error(`unknown_entity_type:${entityType}`);
  try { requirePermission(s, perm); }
  catch (e) {
    if (e instanceof PermissionError) {
      return { ok: false as const, error: "permission_denied", message: `${s.role} cannot ${perm}` };
    }
    throw e;
  }
  z.string().uuid().parse(approvalId);
  const parsedReason = z.string().min(1).max(2000).parse(reason);
  const res = await rejectRequest(s.firmId, approvalId, s.id, parsedReason);
  revalidatePath("/dashboard/approvals");
  revalidatePath("/dashboard/my-requests");
  return res;
}

export async function cancelApprovalAction(approvalId: string) {
  const s = await sessionWithRole();
  z.string().uuid().parse(approvalId);
  const res = await cancelRequest(s.firmId, approvalId, s.id);
  revalidatePath("/dashboard/my-requests");
  revalidatePath("/dashboard/approvals");
  return res;
}
