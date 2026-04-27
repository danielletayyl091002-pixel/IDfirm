"use server";

import { revalidatePath } from "next/cache";
import { withPermission } from "@/lib/auth/with-permission";
import {
  detectAndCreatePermits, updatePermitStatus, updateFormField, attachFormTemplate, getPermit,
} from "@/lib/db/queries/permits";
import type { PermitStatus } from "@/lib/db/schema";

export async function detectPermitsAction(projectId: string) {
  return withPermission("PERMIT_CREATE", {}, async (s) => {
    const r = await detectAndCreatePermits(s.firmId, projectId, s.id);
    revalidatePath(`/dashboard/projects/${projectId}`);
    return r;
  });
}

export async function attachTemplateAction(permitId: string) {
  return withPermission("PERMIT_EDIT_FORM", {}, async (s) => {
    const r = await attachFormTemplate(s.firmId, permitId, s.id);
    revalidatePath(`/dashboard/permits/${permitId}`);
    return r;
  });
}

export async function changePermitStatusAction(
  permitId: string,
  newStatus: PermitStatus,
  payload: Record<string, unknown> = {},
) {
  // Permission depends on the target status.
  const perm =
    newStatus === "submitted" ? "PERMIT_SUBMIT" :
    newStatus === "approved" || newStatus === "approved_with_conditions" || newStatus === "rejected"
      ? "PERMIT_RECORD_DECISION"
      : "PERMIT_EDIT_FORM";

  return withPermission(perm, {}, async (s) => {
    const cur = await getPermit(s.firmId, permitId);
    if (!cur) return { error: "not_found" };
    const r = await updatePermitStatus(s.firmId, permitId, newStatus, s.id, payload);
    revalidatePath(`/dashboard/permits/${permitId}`);
    revalidatePath(`/dashboard/projects/${cur.projectId}`);
    return r;
  });
}

export async function updateFormFieldAction(permitId: string, fieldKey: string, value: string | number | null) {
  return withPermission("PERMIT_EDIT_FORM", {}, async (s) => {
    const r = await updateFormField(s.firmId, permitId, fieldKey, value, s.id);
    revalidatePath(`/dashboard/permits/${permitId}`);
    return r;
  });
}
