/**
 * Zod schemas for the structured property classification (slice 3D.1.5).
 *
 * Covers cross-field rules:
 *   • HDB selected ⇒ hdb_subtype & hdb_room_type must NOT be 'not_applicable'
 *   • Conservation categories (shophouse_commercial_conservation, GCB) auto-set
 *     conservation_status=true via transform.
 *   • floor_area_sqft constrained to 100–10000.
 *   • lease_remaining_years < 30 emits a warning (not rejection).
 */

import { z } from "zod";
import {
  PROPERTY_CATEGORIES, HDB_SUBTYPES, HDB_ROOM_TYPES, TENURE_TYPES, isHDB,
} from "./classification";
import type { PropertyCategory } from "@/lib/db/schema";

export const MOP_STATUSES = ["not_applicable", "within_mop", "past_mop", "unknown"] as const;
export type MopStatus = (typeof MOP_STATUSES)[number];

export const PropertyClassificationSchema = z
  .object({
    propertyCategory: z.enum(PROPERTY_CATEGORIES as unknown as [PropertyCategory, ...PropertyCategory[]]),
    hdbSubtype: z.enum(HDB_SUBTYPES as unknown as [string, ...string[]]).default("not_applicable"),
    hdbRoomType: z.enum(HDB_ROOM_TYPES as unknown as [string, ...string[]]).default("not_applicable"),
    floorAreaSqft: z.number().int().min(100).max(10000).nullable().optional(),
    floorLevel: z.number().int().min(-5).max(150).nullable().optional(),
    yearBuilt: z.number().int().min(1800).max(2100).nullable().optional(),
    tenure: z.enum(TENURE_TYPES as unknown as [string, ...string[]]).default("unknown"),
    leaseRemainingYears: z.number().int().min(0).max(999).nullable().optional(),
    mopStatus: z.enum(MOP_STATUSES).default("unknown"),
    conservationStatus: z.boolean().default(false),
    strataManaged: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (isHDB(v.propertyCategory) && v.hdbSubtype === "not_applicable") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["hdbSubtype"],
        message: "HDB subtype is required for HDB properties.",
      });
    }
    if (isHDB(v.propertyCategory) && v.hdbRoomType === "not_applicable") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["hdbRoomType"],
        message: "HDB room type is required for HDB properties.",
      });
    }
  })
  .transform((v) => {
    // Inherent-conservation categories force conservation_status true.
    const conservation = v.conservationStatus
      || v.propertyCategory === "shophouse_commercial_conservation"
      || v.propertyCategory === "good_class_bungalow";
    return { ...v, conservationStatus: conservation };
  });

export type PropertyClassificationInput = z.input<typeof PropertyClassificationSchema>;
export type PropertyClassificationParsed = z.output<typeof PropertyClassificationSchema>;

/**
 * Compute non-blocking warnings for a parsed classification. Warnings are
 * surfaced in the UI but do NOT prevent submission.
 */
export function classificationWarnings(v: PropertyClassificationParsed): string[] {
  const out: string[] = [];
  if (typeof v.leaseRemainingYears === "number" && v.leaseRemainingYears < 30) {
    out.push(
      `Lease remaining (${v.leaseRemainingYears} yrs) is under 30 — financing and resale may be constrained.`,
    );
  }
  if (v.conservationStatus) {
    out.push("Conservation property — URA approval likely required for any external work.");
  }
  if (v.propertyCategory === "good_class_bungalow") {
    out.push("Good Class Bungalow — URA additions/alterations approval required.");
  }
  if (v.mopStatus === "within_mop") {
    out.push("HDB still within Minimum Occupation Period — renovation restrictions apply.");
  }
  return out;
}
