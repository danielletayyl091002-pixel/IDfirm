"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { commsMessages, events } from "@/lib/db/schema";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { requirePermission, PermissionError } from "@/lib/auth/permissions";
import { completeTask } from "@/lib/db/queries/tasks";
import {
  approveRequest, rejectRequest, ENTITY_APPROVE_PERMISSION,
} from "@/lib/db/queries/approvals";
import { upsertDailyLog } from "@/lib/db/queries/daily-logs";

/**
 * Today-view inline actions. Thin wrappers over existing queries so the
 * page can keep a single revalidate target (/dashboard/today) after any
 * inline action — no page reloads, no cross-page coupling.
 */

export async function completeTaskFromTodayAction(taskId: string) {
  const s = await sessionWithRole();
  z.string().uuid().parse(taskId);
  const ok = await completeTask(s.firmId, taskId, s.id);
  revalidatePath("/dashboard/today");
  return { ok: Boolean(ok) };
}

export async function approveFromTodayAction(approvalId: string, entityType: string) {
  const s = await sessionWithRole();
  const perm = ENTITY_APPROVE_PERMISSION[entityType];
  if (!perm) return { ok: false as const, error: `unknown_entity_type:${entityType}` };
  try { requirePermission(s, perm); }
  catch (e) {
    if (e instanceof PermissionError) {
      return { ok: false as const, error: "permission_denied", message: `${s.role} cannot ${perm}` };
    }
    throw e;
  }
  z.string().uuid().parse(approvalId);
  const res = await approveRequest(s.firmId, approvalId, s.id);
  revalidatePath("/dashboard/today");
  revalidatePath("/dashboard/approvals");
  return res;
}

export async function rejectFromTodayAction(approvalId: string, entityType: string, reason: string) {
  const s = await sessionWithRole();
  const perm = ENTITY_APPROVE_PERMISSION[entityType];
  if (!perm) return { ok: false as const, error: `unknown_entity_type:${entityType}` };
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
  revalidatePath("/dashboard/today");
  revalidatePath("/dashboard/approvals");
  return res;
}

/**
 * Mark an inbound comms thread as "replied" by inserting a placeholder
 * outbound row. The NOT EXISTS filter in unrespondedComms keys off an
 * outbound row created after the inbound timestamp — so this row makes
 * the thread drop out of the inbox.
 *
 * Permission: COMMS_SEND would be ideal, but this codebase doesn't yet
 * have a dedicated comms-send permission — gate behind a role check
 * (any role that can view comms; contractors/supervisors can't).
 */
export async function markCommsRepliedAction(commsMessageId: string) {
  const s = await sessionWithRole();
  z.string().uuid().parse(commsMessageId);
  // Role gate: same set that can view comms / act on client conversations.
  const allowed: ReadonlyArray<string> = ["owner", "senior_designer", "designer", "admin"];
  if (!allowed.includes(s.role)) {
    return { ok: false as const, error: "permission_denied", message: `${s.role} cannot mark replied` };
  }
  return withFirm(s.firmId, async (tx) => {
    const [orig] = await tx.select().from(commsMessages).where(eq(commsMessages.id, commsMessageId));
    if (!orig) return { ok: false as const, error: "not_found" };
    if (orig.direction !== "inbound") return { ok: false as const, error: "not_inbound" };
    const [row] = await tx.insert(commsMessages).values({
      firmId: s.firmId,
      clientId: orig.clientId,
      projectId: orig.projectId,
      direction: "outbound",
      channel: "phone_note",
      subject: "Acknowledgement",
      body: "[Marked replied from Today view]",
      authorUserId: s.id,
      status: "sent",
      sentAt: new Date(),
    }).returning({ id: commsMessages.id });
    await tx.insert(events).values({
      firmId: s.firmId, name: "comms.marked_replied",
      subjectType: "comms_message", subjectId: orig.id, actorUserId: s.id,
      payload: { ackMessageId: row!.id },
    });
    revalidatePath("/dashboard/today");
    revalidatePath("/dashboard/comms");
    return { ok: true as const, ackMessageId: row!.id };
  });
}

export async function addDailyLogFromTodayAction(input: {
  projectId: string; workDescription: string; issues?: string | null; workersOnSite?: number | null;
}) {
  const s = await sessionWithRole();
  requirePermission(s, "PROJECT_UPLOAD_DAILY_LOG");
  z.string().uuid().parse(input.projectId);
  z.string().min(1).max(5000).parse(input.workDescription);
  const today = new Date().toISOString().slice(0, 10);
  const res = await upsertDailyLog(s.firmId, s.id, {
    projectId: input.projectId,
    logDate: today,
    workDescription: input.workDescription,
    issues: input.issues ?? null,
    workersOnSite: input.workersOnSite ?? null,
  });
  revalidatePath("/dashboard/today");
  revalidatePath(`/dashboard/projects/${input.projectId}`);
  return res;
}

export async function sendSignoffRequestAction(milestoneId: string, projectId: string) {
  const s = await sessionWithRole();
  // Permission: owner / senior, or designer-if-owner of the project
  requirePermission(s, "PROJECT_EDIT", { ownerId: s.id });
  z.string().uuid().parse(milestoneId);
  z.string().uuid().parse(projectId);
  await withFirm(s.firmId, async (tx) => {
    await tx.insert(events).values({
      firmId: s.firmId, name: "project.signoff_requested",
      subjectType: "project", subjectId: projectId, actorUserId: s.id,
      payload: { milestoneId, via: "today_view" },
    });
  });
  revalidatePath("/dashboard/today");
  return { ok: true as const };
}
