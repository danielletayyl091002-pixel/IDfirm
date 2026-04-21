/**
 * Anthropic tool definitions for the Quotation agent.
 * One tool — submit_quotation — forces a structured call instead of free-
 * form JSON. If the agent tries to stream plain text, we reject in
 * post-process.
 */

import type Anthropic from "@anthropic-ai/sdk";

export const SUBMIT_QUOTATION_TOOL: Anthropic.Messages.Tool = {
  name: "submit_quotation",
  description:
    "Submit a draft quotation as a structured line-item BOQ. Every line must reference a library item or an explicit labor rate. Do not compute GST; the server does.",
  input_schema: {
    type: "object",
    properties: {
      lines: {
        type: "array",
        minItems: 1,
        maxItems: 200,
        items: {
          type: "object",
          properties: {
            position: { type: "integer", minimum: 1 },
            category: { type: "string" },
            description: { type: "string" },
            qty: { type: "integer", minimum: 1 },
            unit: { type: "string" },
            unit_price_cents: { type: "integer", minimum: 0 },
            total_cents: { type: "integer", minimum: 0 },
            source_material_id: { type: ["string", "null"], format: "uuid" },
            reasoning: { type: "string", minLength: 1, maxLength: 1000 },
            confidence_score_bps: { type: "integer", minimum: 0, maximum: 10000 },
          },
          required: [
            "position", "category", "description", "qty", "unit",
            "unit_price_cents", "total_cents",
            "reasoning", "confidence_score_bps",
          ],
        },
      },
      notes: { type: "string", maxLength: 4000 },
      confidence_score_bps: { type: "integer", minimum: 0, maximum: 10000 },
      needs_human_review: { type: "boolean" },
    },
    required: ["lines", "confidence_score_bps", "needs_human_review"],
  },
};
