/** Comms composer stub. Phase 3 wires Claude to draft client update bodies. */

import { z } from "zod";

export const CommsComposerInputSchema = z.object({
  firmId: z.string().uuid(),
  clientId: z.string().uuid(),
  channel: z.enum(["email", "whatsapp", "phone_note"]),
  intent: z.string().min(1).max(500),  // e.g. "milestone update", "payment reminder"
  projectId: z.string().uuid().nullable().optional(),
});
export type CommsComposerInput = z.infer<typeof CommsComposerInputSchema>;

export const CommsComposerOutputSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    subject: z.string().nullable(),
    body: z.string(),
    confidenceScoreBps: z.number().int().min(0).max(10_000),
    needsHumanReview: z.boolean(),
  }),
  z.object({ ok: z.literal(false), code: z.enum(["missing_api_key", "not_implemented", "unknown"]), error: z.string() }),
]);
export type CommsComposerOutput = z.infer<typeof CommsComposerOutputSchema>;

export async function runCommsComposer(input: unknown): Promise<CommsComposerOutput> {
  CommsComposerInputSchema.parse(input);
  if (!process.env.ANTHROPIC_API_KEY) {
    return CommsComposerOutputSchema.parse({ ok: false, code: "missing_api_key", error: "ANTHROPIC_API_KEY absent." });
  }
  return CommsComposerOutputSchema.parse({ ok: false, code: "not_implemented", error: "Comms composer scheduled for Phase 3." });
}
