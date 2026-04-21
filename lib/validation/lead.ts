import { z } from "zod";

export const PROPERTY_TYPES = ["hdb", "condo", "landed", "commercial"] as const;
export const BUDGET_BANDS = ["<30k", "30-60k", "60-100k", "100k+"] as const;
export const TIMELINES = ["asap", "1-3mo", "3-6mo", "flexible"] as const;
export const LEAD_STATUSES = ["new", "qualified", "quoted", "won", "lost"] as const;

/** Public intake form payload. Honeypot is a hidden field; any non-empty value is a bot. */
export const LeadIntakeSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email().max(200),
  phone: z.string().min(4).max(40),
  propertyAddress: z.string().min(1).max(300),
  propertyType: z.enum(PROPERTY_TYPES),
  scopeDescription: z.string().min(10).max(4000),
  budgetBand: z.enum(BUDGET_BANDS),
  timeline: z.enum(TIMELINES),
  referralSource: z.string().max(200).optional().default(""),
  pdpaConsent: z.literal(true, {
    errorMap: () => ({ message: "PDPA consent is required." }),
  }),
  /** Honeypot — must be empty. */
  website: z.string().max(0, "bot").optional().default(""),
});
export type LeadIntakeInput = z.infer<typeof LeadIntakeSchema>;

export const LeadStatusUpdateSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  reason: z.string().max(500).optional(),
});

export const LeadAssignSchema = z.object({
  userId: z.string().uuid(),
});

export const LeadRowSchema = z.object({
  id: z.string().uuid(),
  createdAt: z.string(),
  status: z.enum(LEAD_STATUSES),
  propertyType: z.enum(PROPERTY_TYPES).nullable(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  budgetBand: z.string().nullable(),
  timeline: z.string().nullable(),
  assignedTo: z.string().uuid().nullable(),
  assignedToName: z.string().nullable(),
  rawInput: z.record(z.string(), z.unknown()),
  pdpaConsentAt: z.string().nullable(),
});
export type LeadRow = z.infer<typeof LeadRowSchema>;

export function budgetBandToCents(band: (typeof BUDGET_BANDS)[number]): { min: number; max: number | null } {
  switch (band) {
    case "<30k":    return { min: 0,        max: 3_000_000 };
    case "30-60k":  return { min: 3_000_000, max: 6_000_000 };
    case "60-100k": return { min: 6_000_000, max: 10_000_000 };
    case "100k+":   return { min: 10_000_000, max: null };
  }
}
