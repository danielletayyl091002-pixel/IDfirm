/**
 * Document extractor — Phase 2 stub. Phase 3 will dispatch per-doc-type
 * (supplier invoice fields, receipt line items, permit extractions, etc).
 */

import { z } from "zod";

export const DocumentExtractorInputSchema = z.object({
  firmId: z.string().uuid(),
  documentId: z.string().uuid(),
  docType: z.string(),
});
export type DocumentExtractorInput = z.infer<typeof DocumentExtractorInputSchema>;

export const DocumentExtractorOutputSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    extractedData: z.record(z.string(), z.unknown()),
    confidenceScoreBps: z.number().int().min(0).max(10_000),
    needsHumanReview: z.boolean(),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum(["missing_api_key", "not_implemented", "unknown"]),
    error: z.string(),
  }),
]);
export type DocumentExtractorOutput = z.infer<typeof DocumentExtractorOutputSchema>;

export async function runDocumentExtractor(input: unknown): Promise<DocumentExtractorOutput> {
  DocumentExtractorInputSchema.parse(input);
  if (!process.env.ANTHROPIC_API_KEY) {
    return DocumentExtractorOutputSchema.parse({
      ok: false, code: "missing_api_key",
      error: "ANTHROPIC_API_KEY absent — extractor cannot run.",
    });
  }
  return DocumentExtractorOutputSchema.parse({
    ok: false, code: "not_implemented",
    error: "Document extractor is scheduled for Phase 3.",
  });
}
