import { z } from "zod";
import { PROPERTY_CATEGORIES, HDB_SUBTYPES, HDB_ROOM_TYPES } from "@/lib/property/classification";
import type { PropertyCategory } from "@/lib/db/schema";

/**
 * Legacy bucket — kept for places that still surface "hdb / condo / landed /
 * commercial". The intake form now collects the structured propertyCategory;
 * legacyPropertyType() in lib/property/classification.ts derives this bucket.
 */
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
  // Slice 3D.1.5: structured property classification.
  propertyCategory: z.enum(PROPERTY_CATEGORIES as unknown as [PropertyCategory, ...PropertyCategory[]]),
  hdbSubtype: z.enum(HDB_SUBTYPES as unknown as [string, ...string[]]).default("not_applicable"),
  hdbRoomType: z.enum(HDB_ROOM_TYPES as unknown as [string, ...string[]]).default("not_applicable"),
  floorAreaSqft: z.number().int().min(100).max(10000).nullable().optional(),
  floorLevel: z.number().int().min(-5).max(150).nullable().optional(),
  yearBuilt: z.number().int().min(1800).max(2100).nullable().optional(),
  tenure: z.enum(["freehold", "leasehold_99", "leasehold_999", "leasehold_103", "leasehold_other", "unknown"]).default("unknown"),
  leaseRemainingYears: z.number().int().min(0).max(999).nullable().optional(),
  scopeDescription: z.string().min(10).max(4000),
  budgetBand: z.enum(BUDGET_BANDS),
  timeline: z.enum(TIMELINES),
  /**
   * "How did you hear about us" — maps to leads.source. Public form
   * doesn't expose phone/partner since those don't make sense as a
   * client self-selection (designer logs them via /dashboard/leads).
   */
  source: z.enum([
    "web", "referral", "social_media", "print_advertising",
    "walk_in", "whatsapp", "other",
  ]).optional().default("web"),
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
  // Legacy 4-bucket — derived from propertyCategory at toRow time.
  propertyType: z.enum(PROPERTY_TYPES).nullable(),
  propertyCategory: z.enum(PROPERTY_CATEGORIES as unknown as [PropertyCategory, ...PropertyCategory[]]),
  hdbSubtype: z.string(),
  hdbRoomType: z.string(),
  floorAreaSqft: z.number().nullable(),
  tenure: z.string(),
  conservationStatus: z.boolean(),
  strataManaged: z.boolean(),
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
