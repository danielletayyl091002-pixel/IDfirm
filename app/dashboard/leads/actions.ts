"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { withPermission } from "@/lib/auth/with-permission";
import { LeadStatusUpdateSchema, LeadAssignSchema, BUDGET_BANDS, TIMELINES } from "@/lib/validation/lead";
import { assignLead, updateLeadStatus } from "@/lib/db/queries/leads";
import { createManualLead } from "@/lib/db/queries/leads-create";
import { PROPERTY_CATEGORIES, HDB_SUBTYPES, HDB_ROOM_TYPES } from "@/lib/property/classification";
import type { PropertyCategory, HdbSubtype, HdbRoomType, LeadSource, TenureType } from "@/lib/db/schema";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

const CreateManualLeadSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  propertyAddress: z.string().trim().max(300).optional().or(z.literal("")),
  propertyCategory: z.enum(PROPERTY_CATEGORIES as unknown as [PropertyCategory, ...PropertyCategory[]]),
  hdbSubtype: z.enum(HDB_SUBTYPES as unknown as [HdbSubtype, ...HdbSubtype[]]).optional(),
  hdbRoomType: z.enum(HDB_ROOM_TYPES as unknown as [HdbRoomType, ...HdbRoomType[]]).optional(),
  tenure: z.enum(["freehold","leasehold_99","leasehold_999","leasehold_103","leasehold_other","unknown"] as const).optional(),
  scopeSummary: z.string().trim().max(2000).optional().or(z.literal("")),
  budgetBand: z.enum(BUDGET_BANDS).optional().nullable(),
  timeline: z.enum(TIMELINES).optional().nullable(),
  source: z.enum(["web","whatsapp","referral","other"] as const),
  assignedToUserId: z.string().uuid().optional().or(z.literal("")),
  internalNotes: z.string().trim().max(2000).optional().or(z.literal("")),
  pdpaConsent: z.boolean(),
});

export async function createLeadAction(raw: unknown) {
  return withPermission("LEAD_CREATE", {}, async (s) => {
    const parsed = CreateManualLeadSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, error: "invalid_input", issues: parsed.error.issues };
    const v = parsed.data;
    const r = await createManualLead(s.firmId, s.id, {
      name: v.name,
      email: v.email || null,
      phone: v.phone || null,
      propertyAddress: v.propertyAddress || null,
      propertyCategory: v.propertyCategory,
      hdbSubtype: v.hdbSubtype as HdbSubtype | undefined,
      hdbRoomType: v.hdbRoomType as HdbRoomType | undefined,
      tenure: v.tenure as TenureType | undefined,
      scopeSummary: v.scopeSummary || null,
      budgetBand: v.budgetBand ?? null,
      timeline: v.timeline ?? null,
      source: v.source as LeadSource,
      assignedToUserId: v.assignedToUserId || null,
      internalNotes: v.internalNotes || null,
      pdpaConsent: v.pdpaConsent,
    });
    if (!r.ok) return r;
    revalidatePath("/dashboard/leads");
    return { ok: true as const, leadId: r.leadId };
  });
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
