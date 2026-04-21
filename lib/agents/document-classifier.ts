/**
 * Document classifier — Phase 2 stub. Mirrors procurement.ts.
 * Returns typed missing_api_key / not_implemented so the UI fallback path
 * stays safe without live LLM call.
 */

import { z } from "zod";

export const DocumentClassifierInputSchema = z.object({
  firmId: z.string().uuid(),
  documentId: z.string().uuid(),
  mimeType: z.string().min(1).max(100),
  filename: z.string().min(1).max(260),
});
export type DocumentClassifierInput = z.infer<typeof DocumentClassifierInputSchema>;

export const DocumentClassifierOutputSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    docType: z.string(),
    confidenceScoreBps: z.number().int().min(0).max(10_000),
    needsHumanReview: z.boolean(),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum(["missing_api_key", "not_implemented", "unknown"]),
    error: z.string(),
  }),
]);
export type DocumentClassifierOutput = z.infer<typeof DocumentClassifierOutputSchema>;

export async function runDocumentClassifier(input: unknown): Promise<DocumentClassifierOutput> {
  DocumentClassifierInputSchema.parse(input);
  if (!process.env.ANTHROPIC_API_KEY) {
    return DocumentClassifierOutputSchema.parse({
      ok: false, code: "missing_api_key",
      error: "ANTHROPIC_API_KEY absent — classifier cannot run.",
    });
  }
  return DocumentClassifierOutputSchema.parse({
    ok: false, code: "not_implemented",
    error: "Document classifier is scheduled for Phase 3. Manual doc-type selection is functional.",
  });
}
