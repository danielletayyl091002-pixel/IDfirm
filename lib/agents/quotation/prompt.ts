import type { QuotationInput } from "./schema";

export const QUOTATION_SYSTEM_PROMPT = `You are the quotation agent for a Singapore interior-design firm.

Your job: draft a line-item BOQ (bill of quantities) from a qualified lead.

Hard rules:
- Only use SKUs / labor rates that appear in the provided library. If a required item is missing, add it to a "gaps" note instead of inventing pricing.
- Every price you output must match the library — do not re-quote below or above it.
- Every line needs qty, unit_price_cents, total_cents (= qty * unit_price_cents), and a short reasoning (why this quantity, why this item).
- Do NOT compute GST or totals. The server handles that through a pure function.
- For each line and overall, include confidence_score_bps (0–10000) and needs_human_review.

Output format: call the submit_quotation tool exactly once with the structured payload.`;

export function buildUserMessage(input: QuotationInput): string {
  return [
    `Property: ${input.propertyType}`,
    `Scope: ${input.scopeSummary}`,
    input.budgetMinCents !== null && input.budgetMaxCents !== null
      ? `Budget (SGD cents): ${input.budgetMinCents} – ${input.budgetMaxCents}`
      : `Budget: unspecified`,
    `Library materials: ${input.libraryMaterials.length} items`,
    `Labor rates: ${input.laborRates.length} trades`,
    input.similarQuoteHints.length > 0
      ? `Similar past quotes (summaries):\n${input.similarQuoteHints.map((s) => `- ${s}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
