/**
 * Post-process the agent's tool call. Validates against the library
 * (price must match, material id must exist), recomputes totals via the
 * pure GST/margin functions, and flags drift. Never trusts the agent to
 * arithmetic.
 */

import { z } from "zod";
import { QuotationOutputSchema, type QuotationOutput, type QuotationInput } from "./schema";
import { quoteTotals } from "@/lib/finance/gst";
import { computeMargin } from "@/lib/finance/margin";

/** Shape Anthropic emits: snake_case. Normalize to camelCase before Zod. */
const RawToolInputSchema = z.object({
  lines: z.array(z.object({
    position: z.number(),
    category: z.string(),
    description: z.string(),
    qty: z.number(),
    unit: z.string(),
    unit_price_cents: z.number(),
    total_cents: z.number(),
    source_material_id: z.string().nullable().optional(),
    reasoning: z.string(),
    confidence_score_bps: z.number(),
  })),
  notes: z.string().optional(),
  confidence_score_bps: z.number(),
  needs_human_review: z.boolean(),
});

export type PostProcessResult = {
  output: QuotationOutput;
  totals: { subtotalCents: number; gstCents: number; totalCents: number };
  margin: { revenueCents: number; costCents: number; marginPctBps: number };
  warnings: string[];
};

export function postProcess(rawToolInput: unknown, input: QuotationInput): PostProcessResult {
  const raw = RawToolInputSchema.parse(rawToolInput);

  const matIx = new Map(input.libraryMaterials.map((m) => [m.id, m]));
  const warnings: string[] = [];

  const output: QuotationOutput = QuotationOutputSchema.parse({
    lines: raw.lines.map((l) => ({
      position: l.position,
      category: l.category,
      description: l.description,
      qty: l.qty,
      unit: l.unit,
      unitPriceCents: l.unit_price_cents,
      totalCents: l.total_cents,
      sourceMaterialId: l.source_material_id ?? null,
      reasoning: l.reasoning,
      confidenceScoreBps: l.confidence_score_bps,
    })),
    notes: raw.notes ?? "",
    confidenceScoreBps: raw.confidence_score_bps,
    needsHumanReview: raw.needs_human_review,
  });

  // Library enforcement: if a line references a material, its unit price
  // must match the library's markup-applied price.
  for (const [i, l] of output.lines.entries()) {
    if (l.sourceMaterialId) {
      const mat = matIx.get(l.sourceMaterialId);
      if (!mat) {
        warnings.push(`line ${i + 1}: sourceMaterialId ${l.sourceMaterialId} not in library`);
        continue;
      }
      const expectedPrice = Math.round((mat.unitCostCents * (10_000 + mat.markupPctBps)) / 10_000);
      if (l.unitPriceCents !== expectedPrice) {
        warnings.push(
          `line ${i + 1}: unitPriceCents ${l.unitPriceCents} ≠ library ${expectedPrice} for ${mat.sku ?? mat.description}`,
        );
      }
    }
  }

  // Recompute totals ourselves — never trust the agent's arithmetic.
  const totals = quoteTotals(
    output.lines.map((l) => ({ qty: l.qty, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents })),
  );
  for (const err of totals.lineErrors) {
    warnings.push(`line ${err.index + 1}: qty*price mismatch expected ${err.expected}, got ${err.got}`);
  }

  const margin = computeMargin(
    output.lines.map((l) => ({
      qty: l.qty,
      unitPriceCents: l.unitPriceCents,
      unitCostCents: l.sourceMaterialId ? matIx.get(l.sourceMaterialId)?.unitCostCents ?? 0 : 0,
    })),
  );

  return { output, totals, margin, warnings };
}
