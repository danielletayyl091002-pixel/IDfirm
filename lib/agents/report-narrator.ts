/**
 * Report narrator — Phase 3 stub. Will take a ReportResult and produce an
 * executive-summary narrative via Opus. Same return-shape contract as other
 * Phase 2 stubs.
 */

import { z } from "zod";

export const ReportNarratorInputSchema = z.object({
  firmId: z.string().uuid(),
  reportKey: z.enum(["pipeline", "quote_win_rate", "ar_aging", "project_margin", "designer_productivity"]),
  data: z.record(z.string(), z.unknown()),
});
export type ReportNarratorInput = z.infer<typeof ReportNarratorInputSchema>;

export const ReportNarratorOutputSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    summary: z.string(),
    highlights: z.array(z.string()),
    confidenceScoreBps: z.number().int().min(0).max(10_000),
    needsHumanReview: z.boolean(),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum(["missing_api_key", "not_implemented", "unknown"]),
    error: z.string(),
  }),
]);
export type ReportNarratorOutput = z.infer<typeof ReportNarratorOutputSchema>;

export async function runReportNarrator(input: unknown): Promise<ReportNarratorOutput> {
  ReportNarratorInputSchema.parse(input);
  if (!process.env.ANTHROPIC_API_KEY) {
    return ReportNarratorOutputSchema.parse({
      ok: false, code: "missing_api_key",
      error: "ANTHROPIC_API_KEY absent — narrator cannot run.",
    });
  }
  return ReportNarratorOutputSchema.parse({
    ok: false, code: "not_implemented",
    error: "Report narrator is scheduled for Phase 3. Manual summary section will appear on each report page.",
  });
}
