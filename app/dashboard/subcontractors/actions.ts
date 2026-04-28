"use server";

import { revalidatePath } from "next/cache";
import { withPermission } from "@/lib/auth/with-permission";
import {
  createSubcontractor, updateSubcontractor, blacklistSubcontractor, restoreSubcontractor,
  linkVendor, markPreferred, type SubcontractorInput,
} from "@/lib/db/queries/subcontractors";
import {
  createWorker, terminateWorker, updateWorker, type WorkerInput,
} from "@/lib/db/queries/subcontractor-workers";
import {
  createRateCard, supersedeRateCard, type RateCardInput,
} from "@/lib/db/queries/subcontractor-rate-cards";
import {
  proposeAssignment, approveAssignment, completeAssignment, cancelAssignment,
  type ProposeInput,
} from "@/lib/db/queries/subcontractor-assignments";
import {
  createCompliance, updateCompliance, revokeCompliance, type ComplianceInput,
} from "@/lib/db/queries/subcontractor-compliance";
import {
  rateAssignment, type RateAssignmentInput,
} from "@/lib/db/queries/subcontractor-ratings";
import { markBlackout } from "@/lib/db/queries/subcontractor-availability";

function bumpSub(subId: string) {
  revalidatePath(`/dashboard/subcontractors/${subId}`);
  revalidatePath(`/dashboard/subcontractors`);
}

export async function createSubcontractorAction(input: SubcontractorInput) {
  return withPermission("SUBCONTRACTOR_CREATE", {}, async (s) => {
    const r = await createSubcontractor(s.firmId, input, s.id);
    revalidatePath("/dashboard/subcontractors");
    return { id: r.id };
  });
}

export async function updateSubcontractorAction(id: string, input: Partial<SubcontractorInput>) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const r = await updateSubcontractor(s.firmId, id, input, s.id);
    bumpSub(id);
    return { ok: r !== null };
  });
}

export async function markPreferredAction(id: string, preferred: boolean) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const ok = await markPreferred(s.firmId, id, preferred, s.id);
    bumpSub(id);
    return { ok };
  });
}

export async function blacklistAction(id: string, reason: string) {
  return withPermission("SUBCONTRACTOR_BLACKLIST", {}, async (s) => {
    const r = await blacklistSubcontractor(s.firmId, id, reason, s.id);
    bumpSub(id);
    return r;
  });
}

export async function restoreAction(id: string) {
  return withPermission("SUBCONTRACTOR_BLACKLIST", {}, async (s) => {
    const r = await restoreSubcontractor(s.firmId, id, s.id);
    bumpSub(id);
    return r;
  });
}

export async function linkVendorAction(subId: string, vendorId: string | null) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const r = await linkVendor(s.firmId, subId, vendorId, s.id);
    bumpSub(subId);
    return r;
  });
}

export async function addWorkerAction(input: WorkerInput) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const r = await createWorker(s.firmId, input, s.id);
    bumpSub(input.subcontractorId);
    return { id: r.id };
  });
}

export async function updateWorkerAction(workerId: string, subId: string, patch: Partial<WorkerInput>) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const r = await updateWorker(s.firmId, workerId, patch, s.id);
    bumpSub(subId);
    return { ok: r !== null };
  });
}

export async function terminateWorkerAction(workerId: string, subId: string) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const r = await terminateWorker(s.firmId, workerId, s.id);
    bumpSub(subId);
    return r;
  });
}

export async function addRateCardAction(input: RateCardInput) {
  return withPermission("SUBCONTRACTOR_RATE_CARD_EDIT", {}, async (s) => {
    const r = await createRateCard(s.firmId, input, s.id);
    bumpSub(input.subcontractorId);
    return { id: r.id };
  });
}

export async function supersedeRateCardAction(
  oldCardId: string, subId: string,
  newCard: { unit: string; rateCents: number; currency?: string; notes?: string | null },
) {
  return withPermission("SUBCONTRACTOR_RATE_CARD_EDIT", {}, async (s) => {
    const r = await supersedeRateCard(s.firmId, oldCardId, newCard, s.id);
    bumpSub(subId);
    return r;
  });
}

export async function proposeAssignmentAction(input: ProposeInput) {
  return withPermission("SUBCONTRACTOR_ASSIGN", {}, async (s) => {
    const r = await proposeAssignment(s.firmId, input, s.id);
    bumpSub(input.subcontractorId);
    revalidatePath(`/dashboard/projects/${input.projectId}`);
    return { id: r.id };
  });
}

export async function approveAssignmentAction(assignmentId: string, subId: string, projectId: string) {
  return withPermission("SUBCONTRACTOR_APPROVE_ASSIGNMENT", {}, async (s) => {
    const r = await approveAssignment(s.firmId, assignmentId, s.id);
    bumpSub(subId);
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}

export async function completeAssignmentAction(assignmentId: string, subId: string, projectId: string) {
  return withPermission("SUBCONTRACTOR_ASSIGN", {}, async (s) => {
    const r = await completeAssignment(s.firmId, assignmentId, s.id);
    bumpSub(subId);
    // Slice 3G Part B: fire-and-forget refresh of project metrics + sub concentration.
    import("@/lib/db/queries/financial-metrics").then((m) => Promise.all([
      m.refreshProjectFinancialMetrics(s.firmId, projectId),
      m.refreshSubcontractorConcentration(s.firmId),
    ])).catch(() => {});
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}

export async function cancelAssignmentAction(
  assignmentId: string, subId: string, projectId: string, reason: string,
) {
  return withPermission("SUBCONTRACTOR_ASSIGN", {}, async (s) => {
    const r = await cancelAssignment(s.firmId, assignmentId, reason, s.id);
    bumpSub(subId);
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}

export async function addComplianceAction(input: ComplianceInput) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const r = await createCompliance(s.firmId, input, s.id);
    bumpSub(input.subcontractorId);
    return { id: r.id };
  });
}

export async function updateComplianceAction(id: string, subId: string, patch: Partial<ComplianceInput>) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const r = await updateCompliance(s.firmId, id, patch, s.id);
    bumpSub(subId);
    return { ok: r !== null };
  });
}

export async function revokeComplianceAction(id: string, subId: string) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const r = await revokeCompliance(s.firmId, id, s.id);
    bumpSub(subId);
    return r;
  });
}

export async function rateAssignmentAction(input: RateAssignmentInput) {
  return withPermission("SUBCONTRACTOR_RATE", {}, async (s) => {
    const r = await rateAssignment(s.firmId, input, s.id);
    if (r.ok) bumpSub(r.subId);
    return r;
  });
}

export async function markBlackoutAction(
  subId: string, startDate: string, endDate: string, notes: string | null,
) {
  return withPermission("SUBCONTRACTOR_EDIT", {}, async (s) => {
    const r = await markBlackout(s.firmId, subId, startDate, endDate, notes, s.id);
    bumpSub(subId);
    return { id: r.id };
  });
}

// ── 0020 work-permit (slice 3D.2-A) ─────────────────────────────────
import {
  updateWorkPermit as qUpdateWorkPermit,
  bulkRefreshStatuses as qBulkRefresh,
  type UpdatePermitInput,
} from "@/lib/db/queries/work-permits";

export async function updateWorkPermitAction(
  workerId: string, subId: string, input: UpdatePermitInput,
) {
  return withPermission("WORK_PERMIT_EDIT", {}, async (s) => {
    const r = await qUpdateWorkPermit(s.firmId, workerId, input, s.id);
    bumpSub(subId);
    return r;
  });
}

export async function bulkRefreshWorkPermitsAction() {
  return withPermission("WORK_PERMIT_EDIT", {}, async (s) => {
    const r = await qBulkRefresh(s.firmId);
    revalidatePath("/dashboard/subcontractors");
    return r;
  });
}
