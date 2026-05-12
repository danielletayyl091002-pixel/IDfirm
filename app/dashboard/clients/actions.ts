"use server";

import { revalidatePath } from "next/cache";
import { withPermission, withDynamicPermission } from "@/lib/auth/with-permission";
import {
  getProjectScope, getTouchpointProjectScope,
} from "@/lib/auth/project-scope";
import { z } from "zod";
import { createClient as qCreateClient } from "@/lib/db/queries/clients";
import { recordReferral as qRecordReferral } from "@/lib/clients/referrals";
import {
  updateClientTier as qUpdateTier,
  refreshClientMetrics as qRefreshMetrics,
} from "@/lib/db/queries/client-lifecycle";
import {
  createTouchpoint as qCreateTouchpoint,
  markTouchpointCompleted as qCompleteTouchpoint,
  skipTouchpoint as qSkipTouchpoint,
} from "@/lib/clients/touchpoints";
import { closeDLP as qCloseDLP, extendDLP as qExtendDLP } from "@/lib/clients/dlp";
import {
  raiseDefect as qRaiseDefect,
  assignDefectFix as qAssignDefect,
  updateDefectStatus as qUpdateDefectStatus,
  closeDefect as qCloseDefect,
} from "@/lib/clients/defects";
import {
  createContract as qCreateContract,
  markVisitCompleted as qCompleteVisit,
  pauseContract as qPauseContract,
  resumeContract as qResumeContract,
  cancelContract as qCancelContract,
  type CreateContractInput,
} from "@/lib/clients/maintenance";
import {
  createOpportunity as qCreateUpsell,
  updateUpsellStatus as qUpdateUpsellStatus,
  convertToLead as qConvertUpsell,
  markWon as qMarkUpsellWon,
  markLost as qMarkUpsellLost,
} from "@/lib/clients/upsells";
import type {
  ClientTier, TouchpointType, DefectStatus, DefectSeverity, UpsellStatus,
} from "@/lib/db/schema";

// ─── Direct creation ───────────────────────────────────────────────
const CreateClientSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  address: z.string().trim().max(500).optional().or(z.literal("")),
  tier: z.enum(["vip", "standard", "one_off", "prospect"]).default("prospect"),
  tierOverride: z.boolean().default(false),
  referredByClientId: z.string().uuid().optional().or(z.literal("")),
  referralSource: z.string().trim().max(200).optional().or(z.literal("")),
  notesRelationship: z.string().trim().max(2000).optional().or(z.literal("")),
  pdpaConsent: z.boolean(),
});

export async function createClientAction(raw: unknown) {
  return withPermission("CLIENT_CREATE", {}, async (s) => {
    const parsed = CreateClientSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, error: "invalid_input", issues: parsed.error.issues };
    const v = parsed.data;
    const r = await qCreateClient(s.firmId, s.id, {
      name: v.name,
      email: v.email || null,
      phone: v.phone || null,
      address: v.address || null,
      tier: v.tier,
      tierOverride: v.tierOverride,
      referralSource: v.referralSource || null,
      notesRelationship: v.notesRelationship || null,
      pdpaConsent: v.pdpaConsent,
    });
    if (!r.ok) return r;
    if (v.referredByClientId && v.referredByClientId.length > 0) {
      const ref = await qRecordReferral(s.firmId, r.clientId, v.referredByClientId, s.id);
      if (!ref.ok) {
        revalidatePath("/dashboard/clients");
        return { ok: true as const, clientId: r.clientId, referralWarning: ref.error };
      }
    }
    revalidatePath("/dashboard/clients");
    return { ok: true as const, clientId: r.clientId };
  });
}

// ─── Tier ──────────────────────────────────────────────────────────
export async function updateClientTierAction(
  clientId: string, newTier: ClientTier, manualOverride: boolean,
) {
  return withPermission("CLIENT_TIER_OVERRIDE", {}, async (s) => {
    const r = await qUpdateTier(s.firmId, clientId, newTier, manualOverride, s.id);
    revalidatePath("/dashboard/clients");
    revalidatePath(`/dashboard/clients/${clientId}`);
    return r;
  });
}

export async function refreshClientMetricsAction(clientId: string) {
  return withPermission("CLIENT_VIEW_ALL", {}, async (s) => {
    const r = await qRefreshMetrics(s.firmId, clientId);
    revalidatePath(`/dashboard/clients/${clientId}`);
    return r;
  });
}

// ─── Touchpoints ──────────────────────────────────────────────────
//
// Slice multi-role-audit (SS-C2): TOUCHPOINT_MANAGE allows
// supervisor_if_assigned. The actions below resolve project scope
// (ownerId + supervisorId) before gating, so the marker fires when the
// supervisor of the project is the actor.
//
export async function createTouchpointAction(input: {
  clientId: string;
  projectId?: string | null;
  touchpointType: TouchpointType;
  dueAt: string;
  title: string;
  notes?: string | null;
  assignedToUserId?: string | null;
}) {
  return withDynamicPermission(
    "TOUCHPOINT_MANAGE",
    async (s) => input.projectId ? getProjectScope(s.firmId, input.projectId) : {},
    async (s) => {
      const r = await qCreateTouchpoint(s.firmId, {
        ...input,
        dueAt: new Date(input.dueAt),
      }, s.id);
      revalidatePath(`/dashboard/clients/${input.clientId}`);
      return r;
    },
  );
}

export async function completeTouchpointAction(
  touchpointId: string, clientId: string, opts: { linkedCommsId?: string | null; notes?: string | null } = {},
) {
  return withDynamicPermission(
    "TOUCHPOINT_MANAGE",
    async (s) => getTouchpointProjectScope(s.firmId, touchpointId),
    async (s) => {
      const r = await qCompleteTouchpoint(s.firmId, touchpointId, s.id, opts);
      revalidatePath(`/dashboard/clients/${clientId}`);
      return r;
    },
  );
}

export async function skipTouchpointAction(
  touchpointId: string, clientId: string, reason: string,
) {
  return withDynamicPermission(
    "TOUCHPOINT_MANAGE",
    async (s) => getTouchpointProjectScope(s.firmId, touchpointId),
    async (s) => {
      const r = await qSkipTouchpoint(s.firmId, touchpointId, s.id, reason);
      revalidatePath(`/dashboard/clients/${clientId}`);
      return r;
    },
  );
}

// ─── DLP ──────────────────────────────────────────────────────────
export async function closeDLPAction(dlpId: string, projectId: string, summary: string) {
  return withPermission("DLP_CLOSE", {}, async (s) => {
    const r = await qCloseDLP(s.firmId, dlpId, s.id, summary);
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}

export async function extendDLPAction(
  dlpId: string, projectId: string, newEndDate: string, reason: string,
) {
  return withPermission("DLP_MANAGE", {}, async (s) => {
    const r = await qExtendDLP(s.firmId, dlpId, newEndDate, reason);
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}

// ─── Defects ──────────────────────────────────────────────────────
export async function raiseDefectAction(input: {
  projectId: string;
  party: "firm" | "client";
  severity: DefectSeverity;
  title: string;
  description: string;
  location?: string | null;
}) {
  return withPermission("DEFECT_RAISE", {}, async (s) => {
    const r = await qRaiseDefect(
      s.firmId, input.projectId,
      { userId: s.id, party: input.party },
      input.severity, input.title, input.description,
      { location: input.location ?? null },
    );
    revalidatePath(`/dashboard/projects/${input.projectId}`);
    return r;
  });
}

export async function assignDefectAction(
  defectId: string, projectId: string,
  opts: { subcontractorId?: string | null; userId?: string | null; scheduledFixDate: string },
) {
  return withPermission("DEFECT_MANAGE", {}, async (s) => {
    const r = await qAssignDefect(s.firmId, defectId, opts, s.id);
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}

export async function updateDefectStatusAction(
  defectId: string, projectId: string, newStatus: DefectStatus,
  payload: Record<string, unknown> = {},
) {
  return withPermission("DEFECT_MANAGE", {}, async (s) => {
    const r = await qUpdateDefectStatus(s.firmId, defectId, newStatus, s.id, payload);
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}

export async function closeDefectAction(
  defectId: string, projectId: string, fixSummary: string,
  opts: { costCents?: number | null } = {},
) {
  return withPermission("DEFECT_CLOSE", {}, async (s) => {
    const r = await qCloseDefect(s.firmId, defectId, s.id, fixSummary, opts);
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}

// ─── Maintenance ──────────────────────────────────────────────────
export async function createMaintenanceContractAction(input: CreateContractInput) {
  return withPermission("MAINTENANCE_CONTRACT_MANAGE", {}, async (s) => {
    const r = await qCreateContract(s.firmId, input, s.id);
    revalidatePath(`/dashboard/clients/${input.clientId}`);
    return r;
  });
}

export async function completeMaintenanceVisitAction(
  visitId: string, clientId: string,
  opts: { subcontractorId?: string | null; notes?: string | null; generatesInvoice: boolean },
) {
  return withPermission("MAINTENANCE_CONTRACT_MANAGE", {}, async (s) => {
    const r = await qCompleteVisit(s.firmId, visitId, s.id, opts);
    revalidatePath(`/dashboard/clients/${clientId}`);
    return r;
  });
}

export async function pauseMaintenanceContractAction(contractId: string, clientId: string) {
  return withPermission("MAINTENANCE_CONTRACT_MANAGE", {}, async (s) => {
    const r = await qPauseContract(s.firmId, contractId, s.id);
    revalidatePath(`/dashboard/clients/${clientId}`);
    return r;
  });
}

export async function resumeMaintenanceContractAction(contractId: string, clientId: string) {
  return withPermission("MAINTENANCE_CONTRACT_MANAGE", {}, async (s) => {
    const r = await qResumeContract(s.firmId, contractId, s.id);
    revalidatePath(`/dashboard/clients/${clientId}`);
    return r;
  });
}

export async function cancelMaintenanceContractAction(
  contractId: string, clientId: string, reason: string,
) {
  return withPermission("MAINTENANCE_CONTRACT_MANAGE", {}, async (s) => {
    const r = await qCancelContract(s.firmId, contractId, s.id, reason);
    revalidatePath(`/dashboard/clients/${clientId}`);
    return r;
  });
}

// ─── Upsells ──────────────────────────────────────────────────────
export async function createUpsellAction(input: {
  clientId: string;
  source: string;
  title: string;
  description?: string | null;
  estimatedValueCents?: number | null;
  assignedToUserId?: string | null;
}) {
  return withPermission("UPSELL_MANAGE", {}, async (s) => {
    const r = await qCreateUpsell(s.firmId, input.clientId, input.source, input.title, {
      description: input.description ?? null,
      estimatedValueCents: input.estimatedValueCents ?? null,
      assignedToUserId: input.assignedToUserId ?? null,
    }, s.id);
    revalidatePath(`/dashboard/clients/${input.clientId}`);
    return r;
  });
}

export async function updateUpsellStatusAction(
  oppId: string, clientId: string, newStatus: UpsellStatus,
) {
  return withPermission("UPSELL_MANAGE", {}, async (s) => {
    const r = await qUpdateUpsellStatus(s.firmId, oppId, newStatus, s.id);
    revalidatePath(`/dashboard/clients/${clientId}`);
    return r;
  });
}

export async function convertUpsellToLeadAction(oppId: string, clientId: string) {
  return withPermission("UPSELL_MANAGE", {}, async (s) => {
    const r = await qConvertUpsell(s.firmId, oppId, s.id);
    revalidatePath(`/dashboard/clients/${clientId}`);
    revalidatePath("/dashboard/leads");
    return r;
  });
}

export async function markUpsellWonAction(
  oppId: string, clientId: string, finalRevenueCents: number,
) {
  return withPermission("UPSELL_MANAGE", {}, async (s) => {
    const r = await qMarkUpsellWon(s.firmId, oppId, s.id, finalRevenueCents);
    revalidatePath(`/dashboard/clients/${clientId}`);
    return r;
  });
}

export async function markUpsellLostAction(
  oppId: string, clientId: string, reason: string,
) {
  return withPermission("UPSELL_MANAGE", {}, async (s) => {
    const r = await qMarkUpsellLost(s.firmId, oppId, s.id, reason);
    revalidatePath(`/dashboard/clients/${clientId}`);
    return r;
  });
}
