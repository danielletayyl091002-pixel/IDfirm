"use server";

import { revalidatePath } from "next/cache";
import { withPermission } from "@/lib/auth/with-permission";
import { releaseAtMilestone as qReleaseAtMilestone } from "@/lib/db/queries/deposit-protection";
import {
  raiseDispute as qRaise,
  updateStatus as qUpdateStatus,
  assignDispute as qAssign,
  draftResponse as qDraft,
  sendResponse as qSend,
  escalateDispute as qEscalate,
  closeDispute as qClose,
  getDispute,
  type RaiseInput,
} from "@/lib/db/queries/disputes";
import type { DisputeStatus } from "@/lib/db/schema";

export async function raiseDisputeAction(input: RaiseInput) {
  return withPermission("DISPUTE_RAISE", {}, async (s) => {
    const r = await qRaise(s.firmId, input, s.id);
    revalidatePath("/dashboard/disputes");
    if (r.ok) revalidatePath(`/dashboard/projects/${input.projectId}`);
    return r;
  });
}

export async function updateDisputeStatusAction(
  disputeId: string, newStatus: DisputeStatus, payload: Record<string, unknown> = {},
) {
  return withPermission("DISPUTE_RESPOND", {}, async (s) => {
    const r = await qUpdateStatus(s.firmId, disputeId, newStatus, s.id, payload);
    revalidatePath(`/dashboard/disputes/${disputeId}`);
    return r;
  });
}

export async function assignDisputeAction(disputeId: string, assigneeId: string | null) {
  return withPermission("DISPUTE_RESPOND", {}, async (s) => {
    const r = await qAssign(s.firmId, disputeId, assigneeId, s.id);
    revalidatePath(`/dashboard/disputes/${disputeId}`);
    return r;
  });
}

export async function draftResponseAction(disputeId: string, draft: string) {
  return withPermission("DISPUTE_RESPOND", {}, async (s) => {
    const r = await qDraft(s.firmId, disputeId, draft, s.id);
    revalidatePath(`/dashboard/disputes/${disputeId}`);
    return r;
  });
}

export async function sendResponseAction(disputeId: string) {
  return withPermission("DISPUTE_RESPOND", {}, async (s) => {
    const r = await qSend(s.firmId, disputeId, s.id);
    revalidatePath(`/dashboard/disputes/${disputeId}`);
    return r;
  });
}

export async function escalateDisputeAction(disputeId: string, escalationReference: string | null) {
  return withPermission("DISPUTE_ESCALATE", {}, async (s) => {
    const r = await qEscalate(s.firmId, disputeId, escalationReference, s.id);
    revalidatePath(`/dashboard/disputes/${disputeId}`);
    return r;
  });
}

export async function closeDisputeAction(disputeId: string, resolutionSummary: string) {
  return withPermission("DISPUTE_CLOSE", {}, async (s) => {
    const cur = await getDispute(s.firmId, disputeId);
    if (!cur) return { error: "not_found" };
    const r = await qClose(s.firmId, disputeId, resolutionSummary, s.id);
    revalidatePath(`/dashboard/disputes/${disputeId}`);
    return r;
  });
}

export async function releaseDepositAtMilestoneAction(
  protectionId: string, milestoneId: string, projectId: string, notes: string | null,
) {
  return withPermission("DEPOSIT_RELEASE", {}, async (s) => {
    const r = await qReleaseAtMilestone(s.firmId, protectionId, milestoneId, s.id, notes);
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}
