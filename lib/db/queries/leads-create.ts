/**
 * Manual / dashboard-created leads (gap-hunt slice 3 — leads-add).
 *
 * Distinct from `submitLead` (public intake form). The manual path:
 *   - bypasses the LeadIntakeSchema honeypot
 *   - allows assignedTo to be set at create time
 *   - persists internalNotes inside rawInput
 *   - lets the caller pick the source (defaults to 'other' since
 *     manually-logged leads usually aren't from the web form)
 */
import { withFirm } from "@/lib/db/client";
import { leads, events } from "@/lib/db/schema";
import type { LeadSource, PropertyCategory, HdbSubtype, HdbRoomType, TenureType } from "@/lib/db/schema";
import { getDefaultsForCategory } from "@/lib/property/classification";
import { budgetBandToCents, BUDGET_BANDS, TIMELINES } from "@/lib/validation/lead";

export type CreateManualLeadInput = {
  name: string;
  email?: string | null;
  phone?: string | null;
  propertyAddress?: string | null;
  propertyCategory: PropertyCategory;
  hdbSubtype?: HdbSubtype;
  hdbRoomType?: HdbRoomType;
  tenure?: TenureType;
  scopeSummary?: string | null;
  budgetBand?: (typeof BUDGET_BANDS)[number] | null;
  timeline?: (typeof TIMELINES)[number] | null;
  source: LeadSource;
  assignedToUserId?: string | null;
  internalNotes?: string | null;
  pdpaConsent: boolean;
};

export async function createManualLead(
  firmId: string,
  actorUserId: string,
  input: CreateManualLeadInput,
): Promise<{ ok: true; leadId: string } | { ok: false; error: string }> {
  if (!input.pdpaConsent) return { ok: false as const, error: "pdpa_consent_required" };
  const defaults = getDefaultsForCategory(input.propertyCategory);
  const band = input.budgetBand ? budgetBandToCents(input.budgetBand) : null;

  return withFirm(firmId, async (tx) => {
    const rawInput = {
      source: "manual_dashboard",
      enteredByUserId: actorUserId,
      name: input.name,
      email: input.email ?? null,
      phone: input.phone ?? null,
      propertyAddress: input.propertyAddress ?? null,
      internalNotes: input.internalNotes ?? null,
      pdpaConsentAt: new Date().toISOString(),
    };

    const [inserted] = await tx
      .insert(leads)
      .values({
        firmId,
        source: input.source,
        rawInput,
        propertyCategory: input.propertyCategory,
        hdbSubtype: (input.hdbSubtype ?? "not_applicable") as never,
        hdbRoomType: (input.hdbRoomType ?? "not_applicable") as never,
        tenure: (input.tenure ?? "unknown") as never,
        conservationStatus: defaults.conservationStatus,
        strataManaged: defaults.strataManaged,
        scopeSummary: input.scopeSummary?.slice(0, 500) ?? null,
        budgetBandMinCents: band?.min ?? null,
        budgetBandMaxCents: band?.max ?? null,
        timeline: input.timeline ?? null,
        status: "new",
        assignedTo: input.assignedToUserId ?? null,
        pdpaConsentAt: new Date(),
      })
      .returning({ id: leads.id });

    if (!inserted) return { ok: false as const, error: "insert_failed" };

    await tx.insert(events).values({
      firmId,
      name: "lead.created",
      subjectType: "lead",
      subjectId: inserted.id,
      actorUserId,
      payload: {
        source: "manual_dashboard",
        leadSource: input.source,
        propertyCategory: input.propertyCategory,
      },
    });

    return { ok: true as const, leadId: inserted.id };
  });
}
