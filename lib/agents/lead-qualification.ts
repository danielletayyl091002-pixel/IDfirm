/** Lead qualification scoring stub. Phase 3 wires hot/warm/cold scoring. */

import { z } from "zod";

export const LeadQualificationInputSchema = z.object({
  firmId: z.string().uuid(),
  leadId: z.string().uuid(),
  scopeSummary: z.string().min(1).max(4000),
  budgetMinCents: z.number().int().nullable(),
  budgetMaxCents: z.number().int().nullable(),
  propertyType: z.enum(["hdb", "condo", "landed", "commercial"]).nullable(),
});
export type LeadQualificationInput = z.infer<typeof LeadQualificationInputSchema>;

export const LeadQualificationOutputSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    score: z.enum(["hot", "warm", "cold"]),
    reason: z.string().min(1),
    confidenceScoreBps: z.number().int().min(0).max(10_000),
    needsHumanReview: z.boolean(),
  }),
  z.object({ ok: z.literal(false), code: z.enum(["missing_api_key", "not_implemented", "unknown"]), error: z.string() }),
]);
export type LeadQualificationOutput = z.infer<typeof LeadQualificationOutputSchema>;

export async function runLeadQualification(input: unknown): Promise<LeadQualificationOutput> {
  LeadQualificationInputSchema.parse(input);
  if (!process.env.ANTHROPIC_API_KEY) {
    return LeadQualificationOutputSchema.parse({ ok: false, code: "missing_api_key", error: "ANTHROPIC_API_KEY absent." });
  }
  return LeadQualificationOutputSchema.parse({ ok: false, code: "not_implemented", error: "Lead qualification scoring scheduled for Phase 3." });
}
