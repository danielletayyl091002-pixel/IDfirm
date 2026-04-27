/**
 * Pure helpers for the structured property classification (slice 3D.1.5).
 * No DB. Consumed by intake form, lead/project detail UI, the permit
 * detector, and the Zod validation in lib/property/validation.ts.
 */

import type {
  PropertyCategory, HdbSubtype, HdbRoomType, TenureType,
} from "@/lib/db/schema";

export const PROPERTY_CATEGORIES: readonly PropertyCategory[] = [
  "hdb", "condo", "apartment_non_strata", "cluster_house",
  "landed_terrace", "landed_semi_detached", "landed_detached", "landed_bungalow",
  "good_class_bungalow", "penthouse", "townhouse", "walkup_apartment",
  "shophouse_residential", "shophouse_commercial_conservation",
  "commercial_office", "commercial_retail", "commercial_fnb",
  "industrial", "mixed_use", "other",
] as const;

export const HDB_SUBTYPES: readonly HdbSubtype[] = [
  "bto", "resale", "sale_of_balance", "executive_condominium",
  "design_build_sell_scheme", "executive_maisonette", "jumbo", "not_applicable",
] as const;

export const HDB_ROOM_TYPES: readonly HdbRoomType[] = [
  "one_room", "two_room", "three_room", "four_room", "five_room",
  "executive", "jumbo", "multi_generation", "studio_apartment", "not_applicable",
] as const;

export const TENURE_TYPES: readonly TenureType[] = [
  "freehold", "leasehold_99", "leasehold_999", "leasehold_103",
  "leasehold_other", "unknown",
] as const;

export const categoryLabels: Record<PropertyCategory, string> = {
  hdb: "HDB flat",
  condo: "Condominium",
  apartment_non_strata: "Apartment (non-strata)",
  cluster_house: "Cluster house",
  landed_terrace: "Terrace house",
  landed_semi_detached: "Semi-detached",
  landed_detached: "Detached",
  landed_bungalow: "Bungalow",
  good_class_bungalow: "Good Class Bungalow",
  penthouse: "Penthouse",
  townhouse: "Townhouse",
  walkup_apartment: "Walk-up apartment",
  shophouse_residential: "Shophouse (residential)",
  shophouse_commercial_conservation: "Shophouse (conservation)",
  commercial_office: "Commercial — office",
  commercial_retail: "Commercial — retail",
  commercial_fnb: "Commercial — F&B",
  industrial: "Industrial",
  mixed_use: "Mixed use",
  other: "Other",
};

export const hdbSubtypeLabels: Record<HdbSubtype, string> = {
  bto: "BTO",
  resale: "Resale",
  sale_of_balance: "Sale of Balance Flats",
  executive_condominium: "Executive Condominium",
  design_build_sell_scheme: "DBSS",
  executive_maisonette: "Executive Maisonette",
  jumbo: "Jumbo",
  not_applicable: "—",
};

export const hdbRoomTypeLabels: Record<HdbRoomType, string> = {
  one_room: "1-room",
  two_room: "2-room",
  three_room: "3-room",
  four_room: "4-room",
  five_room: "5-room",
  executive: "Executive",
  jumbo: "Jumbo",
  multi_generation: "Multi-generation",
  studio_apartment: "Studio apartment",
  not_applicable: "—",
};

export const tenureLabels: Record<TenureType, string> = {
  freehold: "Freehold",
  leasehold_99: "Leasehold 99 yrs",
  leasehold_999: "Leasehold 999 yrs",
  leasehold_103: "Leasehold 103 yrs",
  leasehold_other: "Leasehold (other)",
  unknown: "Unknown",
};

export type CategoryGroup =
  | "public_housing" | "private_strata" | "landed" | "commercial" | "industrial" | "special";

export const groupCategories: Record<CategoryGroup, readonly PropertyCategory[]> = {
  public_housing: ["hdb"],
  private_strata: [
    "condo", "apartment_non_strata", "cluster_house",
    "penthouse", "townhouse", "walkup_apartment",
  ],
  landed: [
    "landed_terrace", "landed_semi_detached", "landed_detached",
    "landed_bungalow", "good_class_bungalow",
  ],
  commercial: [
    "commercial_office", "commercial_retail", "commercial_fnb",
    "shophouse_residential", "shophouse_commercial_conservation",
    "mixed_use",
  ],
  industrial: ["industrial"],
  special: ["other"],
};

export const groupLabels: Record<CategoryGroup, string> = {
  public_housing: "Public housing",
  private_strata: "Private strata",
  landed: "Landed",
  commercial: "Commercial",
  industrial: "Industrial",
  special: "Other",
};

export function groupOf(category: PropertyCategory): CategoryGroup {
  for (const g of Object.keys(groupCategories) as CategoryGroup[]) {
    if (groupCategories[g].includes(category)) return g;
  }
  return "special";
}

const HDB_CATEGORIES = new Set<PropertyCategory>(["hdb"]);
const STRATA_CATEGORIES = new Set<PropertyCategory>([
  "condo", "penthouse", "cluster_house", "apartment_non_strata",
  "townhouse", "walkup_apartment",
]);
const URA_CATEGORIES = new Set<PropertyCategory>([
  "shophouse_commercial_conservation", "good_class_bungalow",
]);
const RESIDENTIAL_CATEGORIES = new Set<PropertyCategory>([
  "hdb", "condo", "apartment_non_strata", "cluster_house",
  "landed_terrace", "landed_semi_detached", "landed_detached",
  "landed_bungalow", "good_class_bungalow", "penthouse", "townhouse",
  "walkup_apartment", "shophouse_residential",
]);

export function isHDB(category: PropertyCategory): boolean {
  return HDB_CATEGORIES.has(category);
}

export function isResidential(category: PropertyCategory): boolean {
  return RESIDENTIAL_CATEGORIES.has(category);
}

export function requiresMCST(category: PropertyCategory, strataManaged: boolean): boolean {
  return STRATA_CATEGORIES.has(category) || strataManaged;
}

export function requiresURA(category: PropertyCategory, conservationStatus: boolean): boolean {
  return URA_CATEGORIES.has(category) || conservationStatus;
}

/**
 * Map the structured property_category to the legacy bucket string used by
 * `permit_requirements.property_type` (text 'hdb' | 'condo' | 'landed' |
 * 'commercial' | 'any') and by Phase-1 reporting / quotation surfaces.
 */
export function legacyPropertyType(
  category: PropertyCategory,
): "hdb" | "condo" | "landed" | "commercial" {
  if (HDB_CATEGORIES.has(category)) return "hdb";
  if (STRATA_CATEGORIES.has(category)) return "condo";
  if (
    category === "landed_terrace" || category === "landed_semi_detached" ||
    category === "landed_detached" || category === "landed_bungalow" ||
    category === "good_class_bungalow"
  ) return "landed";
  if (
    category === "commercial_office" || category === "commercial_retail" ||
    category === "commercial_fnb" || category === "shophouse_residential" ||
    category === "shophouse_commercial_conservation" || category === "industrial" ||
    category === "mixed_use"
  ) return "commercial";
  return "condo"; // 'other' fallback bucket
}

export type CategoryDefaults = {
  hdbSubtype: HdbSubtype;
  hdbRoomType: HdbRoomType;
  conservationStatus: boolean;
  strataManaged: boolean;
};

export function getDefaultsForCategory(category: PropertyCategory): CategoryDefaults {
  return {
    hdbSubtype: isHDB(category) ? "resale" : "not_applicable",
    hdbRoomType: isHDB(category) ? "four_room" : "not_applicable",
    conservationStatus: URA_CATEGORIES.has(category),
    strataManaged: STRATA_CATEGORIES.has(category),
  };
}

/** Stable badge color per family — uses tokens from app/globals.css. */
export function categoryBadgeClass(category: PropertyCategory): string {
  const g = groupOf(category);
  switch (g) {
    case "public_housing": return "bg-emerald-100 text-emerald-900 border-emerald-200";
    case "private_strata": return "bg-blue-100 text-blue-900 border-blue-200";
    case "landed":         return "bg-amber-100 text-amber-900 border-amber-200";
    case "commercial":     return "bg-purple-100 text-purple-900 border-purple-200";
    case "industrial":     return "bg-slate-200 text-slate-900 border-slate-300";
    case "special":
    default:               return "bg-neutral-100 text-neutral-900 border-neutral-200";
  }
}
