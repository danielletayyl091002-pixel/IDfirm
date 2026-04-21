"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { LeadStatusUpdateSchema, LeadAssignSchema } from "@/lib/validation/lead";
import { assignLead, updateLeadStatus } from "@/lib/db/queries/leads";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

export async function updateLeadStatusAction(id: string, input: unknown) {
  const s = await session();
  z.string().uuid().parse(id);
  const data = LeadStatusUpdateSchema.parse(input);
  const row = await updateLeadStatus(s.firmId, id, data.status, data.reason);
  if (!row) return { ok: false as const, error: "Not found or RLS denied." };
  revalidatePath("/dashboard/leads");
  revalidatePath(`/dashboard/leads/${id}`);
  return { ok: true as const, row };
}

export async function assignLeadAction(id: string, input: unknown) {
  const s = await session();
  z.string().uuid().parse(id);
  const data = LeadAssignSchema.parse(input);
  const row = await assignLead(s.firmId, id, data.userId);
  if (!row) return { ok: false as const, error: "Not found or RLS denied." };
  revalidatePath("/dashboard/leads");
  revalidatePath(`/dashboard/leads/${id}`);
  return { ok: true as const, row };
}
