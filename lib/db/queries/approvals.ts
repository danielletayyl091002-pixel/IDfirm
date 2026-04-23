import { and, desc, eq, inArray, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { approvals, events, quotes, paymentRuns, users } from "@/lib/db/schema";
import type { Permission } from "@/lib/auth/permissions";

/**
 * Approvals are polymorphic: (entity_type, entity_id) identifies what's
 * being reviewed. Lifecycle is pending → approved | rejected | cancelled.
 * Every state transition is atomic with the underlying entity's status
 * flip (e.g., quote → 'approved') and emits an event.
 */

export const ENTITY_APPROVE_PERMISSION: Record<string, Permission> = {
  quote: "QUOTE_APPROVE",
  variation: "VARIATION_APPROVE",
  payment_run: "PAYMENT_RUN_APPROVE",
  library_material_rate_change: "LIBRARY_BULK_RATE_CHANGE",
  library_labor_rate_change: "LIBRARY_BULK_RATE_CHANGE",
  client_tier_change: "CLIENT_TIER_EDIT",
};

export type ApprovalRow = {
  id: string;
  entityType: string;
  entityId: string;
  requestedByUserId: string;
  requesterName: string | null;
  requestedAt: string;
  reviewerUserId: string | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  rejectionReason: string | null;
  approvalContext: Record<string, unknown>;
};

function toRow(r: {
  id: string; entityType: string; entityId: string;
  requestedByUserId: string; requesterName: string | null; requestedAt: Date;
  reviewerUserId: string | null; reviewerName: string | null; reviewedAt: Date | null;
  status: string; rejectionReason: string | null; approvalContext: unknown;
}): ApprovalRow {
  return {
    id: r.id, entityType: r.entityType, entityId: r.entityId,
    requestedByUserId: r.requestedByUserId, requesterName: r.requesterName,
    requestedAt: r.requestedAt.toISOString(),
    reviewerUserId: r.reviewerUserId, reviewerName: r.reviewerName,
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
    status: r.status as ApprovalRow["status"],
    rejectionReason: r.rejectionReason,
    approvalContext: (r.approvalContext ?? {}) as Record<string, unknown>,
  };
}

const baseSelect = {
  id: approvals.id, entityType: approvals.entityType, entityId: approvals.entityId,
  requestedByUserId: approvals.requestedByUserId,
  requesterName: users.name,
  requestedAt: approvals.requestedAt,
  reviewerUserId: approvals.reviewerUserId,
  reviewerName: dsql<string | null>`null`.as("reviewer_name"),
  reviewedAt: approvals.reviewedAt,
  status: approvals.status,
  rejectionReason: approvals.rejectionReason,
  approvalContext: approvals.approvalContext,
};

export async function listPendingForUser(firmId: string, _userId: string): Promise<ApprovalRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select(baseSelect)
      .from(approvals)
      .leftJoin(users, eq(users.id, approvals.requestedByUserId))
      .where(eq(approvals.status, "pending"))
      .orderBy(desc(approvals.requestedAt))
      .limit(200);
    return rows.map(toRow);
  });
}

export async function listMyRequests(firmId: string, userId: string, statusFilter?: ApprovalRow["status"]): Promise<ApprovalRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select(baseSelect)
      .from(approvals)
      .leftJoin(users, eq(users.id, approvals.requestedByUserId))
      .where(and(
        eq(approvals.requestedByUserId, userId),
        statusFilter ? eq(approvals.status, statusFilter) : undefined,
      ))
      .orderBy(desc(approvals.requestedAt))
      .limit(200);
    return rows.map(toRow);
  });
}

export async function listReviewedByMe(firmId: string, userId: string): Promise<ApprovalRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select(baseSelect)
      .from(approvals)
      .leftJoin(users, eq(users.id, approvals.requestedByUserId))
      .where(eq(approvals.reviewerUserId, userId))
      .orderBy(desc(approvals.reviewedAt))
      .limit(200);
    return rows.map(toRow);
  });
}

export async function countPendingForUser(firmId: string, _userId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(approvals).where(eq(approvals.status, "pending"));
    return r?.n ?? 0;
  });
}

export async function requestApproval(
  firmId: string, entityType: string, entityId: string, requestedByUserId: string,
  context: Record<string, unknown>,
): Promise<{ id: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(approvals).values({
      firmId, entityType, entityId, requestedByUserId, approvalContext: context,
    }).returning({ id: approvals.id });
    await tx.insert(events).values({
      firmId, name: "approval.requested",
      subjectType: entityType as never, subjectId: entityId, actorUserId: requestedByUserId,
      payload: { approvalId: row!.id, context },
    });
    return { id: row!.id };
  });
}

/**
 * Approve a pending approval atomically: update approval row + mutate the
 * underlying entity's status (quote → approved, payment_run → approved,
 * etc.) + emit approval.approved event.
 */
export async function approveRequest(
  firmId: string, approvalId: string, reviewerUserId: string,
): Promise<{ ok: true; entityType: string; entityId: string } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(approvals).where(eq(approvals.id, approvalId));
    if (!row) return { ok: false as const, error: "not_found" };
    if (row.status !== "pending") return { ok: false as const, error: `not_pending:${row.status}` };

    await tx.update(approvals).set({
      status: "approved", reviewerUserId, reviewedAt: new Date(), updatedAt: new Date(),
    }).where(eq(approvals.id, approvalId));

    // Cascade to the underlying entity.
    if (row.entityType === "quote" || row.entityType === "variation") {
      await tx.update(quotes).set({ status: "approved", updatedAt: new Date() }).where(eq(quotes.id, row.entityId));
    } else if (row.entityType === "payment_run") {
      await tx.update(paymentRuns).set({ status: "scheduled", updatedAt: new Date() }).where(eq(paymentRuns.id, row.entityId));
    }
    // Other entity_types (library rate changes, client tier) require
    // caller-side fulfillment via a follow-up action — they read the
    // approval.approvalContext to apply the change.

    await tx.insert(events).values({
      firmId, name: "approval.approved",
      subjectType: row.entityType as never, subjectId: row.entityId, actorUserId: reviewerUserId,
      payload: { approvalId },
    });
    return { ok: true as const, entityType: row.entityType, entityId: row.entityId };
  });
}

export async function rejectRequest(
  firmId: string, approvalId: string, reviewerUserId: string, reason: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(approvals).where(eq(approvals.id, approvalId));
    if (!row) return { ok: false as const, error: "not_found" };
    if (row.status !== "pending") return { ok: false as const, error: `not_pending:${row.status}` };

    await tx.update(approvals).set({
      status: "rejected", reviewerUserId, reviewedAt: new Date(),
      rejectionReason: reason.slice(0, 2000), updatedAt: new Date(),
    }).where(eq(approvals.id, approvalId));

    // Cascade: quote rejected → back to draft for re-edit; payment_run → back to draft.
    if (row.entityType === "quote" || row.entityType === "variation") {
      await tx.update(quotes).set({ status: "draft", updatedAt: new Date() }).where(eq(quotes.id, row.entityId));
    } else if (row.entityType === "payment_run") {
      await tx.update(paymentRuns).set({ status: "draft", updatedAt: new Date() }).where(eq(paymentRuns.id, row.entityId));
    }

    await tx.insert(events).values({
      firmId, name: "approval.rejected",
      subjectType: row.entityType as never, subjectId: row.entityId, actorUserId: reviewerUserId,
      payload: { approvalId, reason },
    });
    return { ok: true as const };
  });
}

export async function cancelRequest(
  firmId: string, approvalId: string, requesterUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(approvals).where(eq(approvals.id, approvalId));
    if (!row) return { ok: false as const, error: "not_found" };
    if (row.requestedByUserId !== requesterUserId) return { ok: false as const, error: "not_requester" };
    if (row.status !== "pending") return { ok: false as const, error: `not_pending:${row.status}` };

    await tx.update(approvals).set({
      status: "cancelled", updatedAt: new Date(),
    }).where(eq(approvals.id, approvalId));

    if (row.entityType === "quote" || row.entityType === "variation") {
      await tx.update(quotes).set({ status: "draft", updatedAt: new Date() }).where(eq(quotes.id, row.entityId));
    }
    await tx.insert(events).values({
      firmId, name: "approval.cancelled",
      subjectType: row.entityType as never, subjectId: row.entityId, actorUserId: requesterUserId,
      payload: { approvalId },
    });
    return { ok: true as const };
  });
}

/** Helpers for the UI: find open approval for an entity (if any). */
export async function getOpenApprovalFor(firmId: string, entityType: string, entityId: string) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(approvals).where(and(
      eq(approvals.entityType, entityType),
      eq(approvals.entityId, entityId),
      inArray(approvals.status, ["pending", "approved"]),
    )).orderBy(desc(approvals.requestedAt)).limit(1);
    return r ?? null;
  });
}
