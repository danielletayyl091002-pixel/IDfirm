/**
 * Procurement (PO drafting) agent — Phase 2 stub. Returns not_implemented
 * even when API keys are present; the UI falls back to the manual path
 * with a banner. Kept as a first-class file so the agent-mode toggle has
 * something to dispatch to and audit checks 3/4 stay green.
 */

import { z } from "zod";

export const ProcurementAgentInputSchema = z.object({
  firmId: z.string().uuid(),
  quoteId: z.string().uuid().nullable(),
  vendorHint: z.string().max(200).nullable().default(null),
});
export type ProcurementAgentInput = z.infer<typeof ProcurementAgentInputSchema>;

export const ProcurementAgentOutputSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    vendorSuggestionId: z.string().uuid().nullable(),
    lines: z.array(z.object({
      description: z.string(),
      qty: z.number().int().positive(),
      unit: z.string(),
      unitPriceCents: z.number().int().nonnegative(),
      totalCents: z.number().int().nonnegative(),
      reasoning: z.string(),
      confidenceScoreBps: z.number().int().min(0).max(10_000),
    })),
    confidenceScoreBps: z.number().int().min(0).max(10_000),
    needsHumanReview: z.boolean(),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum(["not_implemented", "missing_api_key", "unknown"]),
    error: z.string(),
  }),
]);
export type ProcurementAgentOutput = z.infer<typeof ProcurementAgentOutputSchema>;

/**
 * Phase 2 stub. When keys are absent → missing_api_key. When keys are
 * present but the LLM path hasn't been wired → not_implemented. Either
 * way: UI falls back to manual with a banner.
 */
export async function runProcurementAgent(input: unknown): Promise<ProcurementAgentOutput> {
  ProcurementAgentInputSchema.parse(input);
  if (!process.env.ANTHROPIC_API_KEY) {
    return ProcurementAgentOutputSchema.parse({
      ok: false, code: "missing_api_key",
      error: "ANTHROPIC_API_KEY absent — PO drafting agent cannot run.",
    });
  }
  return ProcurementAgentOutputSchema.parse({
    ok: false, code: "not_implemented",
    error: "Procurement agent is scheduled for Phase 3. Manual PO drafting is fully functional.",
  });
}
