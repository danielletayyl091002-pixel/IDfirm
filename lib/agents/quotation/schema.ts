import { z } from "zod";

/**
 * All agent outputs carry confidence_score (bps) + needs_human_review
 * per BACKLOG Phase 1 rule. Inputs carry the lead context we trust.
 */

export const QuotationInputSchema = z.object({
  leadId: z.string().uuid(),
  firmId: z.string().uuid(),
  scopeSummary: z.string().min(1).max(5000),
  propertyType: z.enum(["hdb", "condo", "landed", "commercial"]),
  budgetMinCents: z.number().int().nonnegative().nullable(),
  budgetMaxCents: z.number().int().nonnegative().nullable(),
  libraryMaterials: z.array(z.object({
    id: z.string().uuid(),
    category: z.string(),
    sku: z.string().nullable(),
    description: z.string(),
    unit: z.string(),
    unitCostCents: z.number().int().nonnegative(),
    markupPctBps: z.number().int().min(0),
    hdbApproved: z.boolean(),
  })),
  laborRates: z.array(z.object({
    id: z.string().uuid(),
    trade: z.string(),
    rateCents: z.number().int().nonnegative(),
    unit: z.string(),
  })),
  similarQuoteHints: z.array(z.string()).max(10).default([]),
});
export type QuotationInput = z.infer<typeof QuotationInputSchema>;

export const QuotationLineSchema = z.object({
  position: z.number().int().min(1),
  category: z.string().min(1),
  description: z.string().min(1),
  qty: z.number().int().positive(),
  unit: z.string().min(1),
  unitPriceCents: z.number().int().nonnegative(),
  totalCents: z.number().int().nonnegative(),
  sourceMaterialId: z.string().uuid().nullable(),
  reasoning: z.string().min(1).max(1000),
  confidenceScoreBps: z.number().int().min(0).max(10_000),
});

export const QuotationOutputSchema = z.object({
  lines: z.array(QuotationLineSchema).min(1).max(200),
  notes: z.string().max(4000).default(""),
  confidenceScoreBps: z.number().int().min(0).max(10_000),
  needsHumanReview: z.boolean(),
});
export type QuotationOutput = z.infer<typeof QuotationOutputSchema>;
