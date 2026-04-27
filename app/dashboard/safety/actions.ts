"use server";

import { revalidatePath } from "next/cache";
import { withPermission } from "@/lib/auth/with-permission";
import {
  reportIncident as qReport,
  updateStatus as qUpdateStatus,
  markMOMSubmitted as qMarkMOM,
  closeIncident as qClose,
  attachDocument as qAttach,
  type ReportInput,
} from "@/lib/db/queries/workplace-incidents";
import type { IncidentStatus } from "@/lib/db/schema";

export async function reportIncidentAction(input: ReportInput) {
  return withPermission("INCIDENT_REPORT", {}, async (s) => {
    const r = await qReport(s.firmId, input, s.id);
    revalidatePath("/dashboard/safety/incidents");
    if (r.ok) revalidatePath(`/dashboard/projects/${input.projectId}`);
    return r;
  });
}

export async function updateIncidentStatusAction(incidentId: string, newStatus: IncidentStatus) {
  return withPermission("INCIDENT_INVESTIGATE", {}, async (s) => {
    const r = await qUpdateStatus(s.firmId, incidentId, newStatus, s.id);
    revalidatePath(`/dashboard/safety/incidents/${incidentId}`);
    return r;
  });
}

export async function markMOMSubmittedAction(incidentId: string, reference: string) {
  return withPermission("INCIDENT_MOM_SUBMIT", {}, async (s) => {
    const r = await qMarkMOM(s.firmId, incidentId, reference, s.id);
    revalidatePath(`/dashboard/safety/incidents/${incidentId}`);
    return r;
  });
}

export async function closeIncidentAction(
  incidentId: string, rca: string, correctiveActions: string,
) {
  return withPermission("INCIDENT_INVESTIGATE", {}, async (s) => {
    const r = await qClose(s.firmId, incidentId, rca, correctiveActions, s.id);
    revalidatePath(`/dashboard/safety/incidents/${incidentId}`);
    return r;
  });
}

export async function attachIncidentDocumentAction(
  incidentId: string, documentId: string, caption?: string | null,
) {
  return withPermission("INCIDENT_INVESTIGATE", {}, async (s) => {
    const r = await qAttach(s.firmId, incidentId, documentId, s.id, caption);
    revalidatePath(`/dashboard/safety/incidents/${incidentId}`);
    return r;
  });
}
