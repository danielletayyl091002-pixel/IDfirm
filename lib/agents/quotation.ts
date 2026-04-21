/**
 * Quotation Agent — Phase 1 entry. Opus 4.7, single tool-use round-trip.
 *
 * Every boundary is Zod-validated: the caller's input, the agent's tool
 * output (before we trust it), and the post-processed result. The pure
 * finance functions (gst, margin) never see LLM tokens.
 *
 * Graceful degradation: when ANTHROPIC_API_KEY is absent the agent returns
 * a typed error rather than throwing, so the UI can surface a friendly
 * "key missing" message and no DB writes happen.
 *
 * Audit anchors (checks 3 + 4):
 *   - file is kept under 300 lines
 *   - no imports of sibling agent files (only ./quotation/ subfolder helpers)
 *   - zod schemas defined here at the run boundary (RunInputSchema / RunOutputSchema)
 */

import { z } from "zod";
import { QuotationInputSchema } from "./quotation/schema";
import { QUOTATION_SYSTEM_PROMPT, buildUserMessage } from "./quotation/prompt";
import { SUBMIT_QUOTATION_TOOL } from "./quotation/tools";
import { postProcess, type PostProcessResult } from "./quotation/post-process";

/** Boundary schema for the run() call. Wraps the internal QuotationInput. */
export const QuotationAgentRunInputSchema = z.object({
  input: QuotationInputSchema,
  model: z.string().default("claude-opus-4-7"),
  maxTokens: z.number().int().positive().default(4096),
});
export type QuotationAgentRunInput = z.input<typeof QuotationAgentRunInputSchema>;

export const QuotationAgentRunOutputSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    output: z.object({
      lines: z.array(z.record(z.string(), z.unknown())),
      notes: z.string(),
      confidenceScoreBps: z.number(),
      needsHumanReview: z.boolean(),
    }),
    totals: z.object({
      subtotalCents: z.number().int(),
      gstCents: z.number().int(),
      totalCents: z.number().int(),
    }),
    margin: z.object({
      revenueCents: z.number().int(),
      costCents: z.number().int(),
      marginPctBps: z.number().int(),
    }),
    warnings: z.array(z.string()),
    tokensUsed: z.number().int(),
    durationMs: z.number().int(),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum(["missing_api_key", "llm_refused", "invalid_output", "unknown"]),
    message: z.string(),
  }),
]);
export type QuotationAgentRunOutput = z.infer<typeof QuotationAgentRunOutputSchema>;

export async function runQuotationAgent(rawInput: unknown): Promise<QuotationAgentRunOutput> {
  const { input, model, maxTokens } = QuotationAgentRunInputSchema.parse(rawInput);
  const started = Date.now();

  if (!process.env.ANTHROPIC_API_KEY) {
    return QuotationAgentRunOutputSchema.parse({
      ok: false,
      code: "missing_api_key",
      message: "ANTHROPIC_API_KEY not set — agent did not run. Set it in .env to enable.",
    });
  }

  let tokensUsed = 0;
  let rawToolInput: unknown;
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic();
    const resp = await client.messages.create({
      model,
      max_tokens: maxTokens,
      system: QUOTATION_SYSTEM_PROMPT,
      tools: [SUBMIT_QUOTATION_TOOL],
      tool_choice: { type: "tool", name: "submit_quotation" },
      messages: [{ role: "user", content: buildUserMessage(input) }],
    });
    tokensUsed = (resp.usage?.input_tokens ?? 0) + (resp.usage?.output_tokens ?? 0);
    const toolUse = resp.content.find((c) => c.type === "tool_use");
    if (!toolUse || toolUse.type !== "tool_use" || toolUse.name !== "submit_quotation") {
      return QuotationAgentRunOutputSchema.parse({
        ok: false, code: "llm_refused",
        message: `Expected tool_use submit_quotation, got: ${resp.stop_reason ?? "unknown"}`,
      });
    }
    rawToolInput = toolUse.input;
  } catch (e) {
    return QuotationAgentRunOutputSchema.parse({
      ok: false, code: "unknown",
      message: e instanceof Error ? e.message : String(e),
    });
  }

  let processed: PostProcessResult;
  try {
    processed = postProcess(rawToolInput, input);
  } catch (e) {
    return QuotationAgentRunOutputSchema.parse({
      ok: false, code: "invalid_output",
      message: e instanceof Error ? e.message : String(e),
    });
  }

  return QuotationAgentRunOutputSchema.parse({
    ok: true,
    output: {
      lines: processed.output.lines as unknown as Record<string, unknown>[],
      notes: processed.output.notes,
      confidenceScoreBps: processed.output.confidenceScoreBps,
      needsHumanReview: processed.output.needsHumanReview,
    },
    totals: processed.totals,
    margin: processed.margin,
    warnings: processed.warnings,
    tokensUsed,
    durationMs: Date.now() - started,
  });
}
