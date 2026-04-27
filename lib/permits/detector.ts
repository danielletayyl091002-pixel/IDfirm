/**
 * Pure permit detection. No DB.
 *
 * Slice 3D.1.5 refactor:
 *   - The function now accepts a structured property context: category +
 *     HDB subtype/room + conservation/strata flags + floor area + scope.
 *   - It still consumes `permit_requirements` rules (legacy bucket-based)
 *     by deriving the legacy bucket from the new property_category, and
 *     additionally consumes `property_attribute_rules` for category-driven
 *     permit triggers (penthouse → BCA, condo baseline → MCST, etc.).
 *   - It returns permits AND a separate advisories array — soft signals
 *     that aren't permits but should be surfaced to the project owner
 *     (MOP renovation restrictions, URA conservation, MCST consult).
 *
 * The pre-existing 3D.1 signature `detectRequiredPermits(propertyType,
 * scope, lineItems, rules)` is preserved as a thin wrapper for
 * backwards compatibility — verify-permits.ts still passes against it.
 */

import type { PermitType, PropertyCategory, HdbSubtype, HdbRoomType } from "@/lib/db/schema";
import { legacyPropertyType } from "@/lib/property/classification";

export type PermitRequirementRule = {
  id: string;
  propertyType: string; // 'hdb' | 'condo' | 'landed' | 'commercial' | 'any'
  permitType: PermitType;
  scopeKeywords: string[];
  rationale: string;
  leadTimeDays: number;
  isActive: boolean;
};

export type PropertyAttributeRule = {
  id: string;
  propertyCategory: PropertyCategory;
  hdbSubtype: HdbSubtype | null;
  hdbRoomType: HdbRoomType | null;
  triggersPermitType: PermitType | null;
  requiresMcstApproval: boolean;
  requiresUraApproval: boolean;
  structuralChangeLeadTimeDays: number | null;
  notes: string | null;
  active: boolean;
};

export type DetectedPermit = {
  permitType: PermitType;
  rationale: string;
  leadTimeDays: number;
  triggeringScopeItems: string[];
};

export type PermitAdvisory = {
  kind: "mop_restriction" | "ura_conservation" | "mcst_consult" | "gcb_addition" | "structural";
  message: string;
};

export type LineItemForDetection = {
  category: string | null;
  description: string;
};

export type DetectionContext = {
  propertyCategory: PropertyCategory;
  hdbSubtype: HdbSubtype;
  hdbRoomType: HdbRoomType;
  conservationStatus: boolean;
  strataManaged: boolean;
  floorAreaSqft: number | null;
  mopStatus: string;
  scopeSummary: string | null;
  lineItems: LineItemForDetection[];
};

export type DetectionResult = {
  permits: DetectedPermit[];
  advisories: PermitAdvisory[];
};

const NORM = (s: string) => s.toLowerCase();

const STRUCTURAL_KEYWORDS = ["structural", "load bearing", "load-bearing", "beam", "column", "slab", "hack"];
const EXTERNAL_KEYWORDS = ["external", "façade", "facade", "elevation", "exterior"];
const ADDITION_KEYWORDS = ["extension", "addition", "a&a", "rebuild"];
const ANY_RENO_KEYWORDS = ["reno", "renovation", "tiling", "plumbing", "electrical", "carpentry", "painting", "flooring"];

function hitsAny(text: string, lines: string[], keywords: string[]): string[] {
  const hits: string[] = [];
  for (const k of keywords) {
    const kk = NORM(k);
    if (!kk) continue;
    if (text.includes(kk)) hits.push(`scope:${k}`);
    else for (const ld of lines) if (ld.includes(kk)) { hits.push(`line:${k}`); break; }
  }
  return Array.from(new Set(hits));
}

/**
 * Apply legacy permit_requirements rules. Matches when:
 *   - rule.propertyType matches the legacy bucket of the category (or 'any')
 *   - AND at least one scope_keyword appears in scope text or line description.
 */
function applyRequirementRules(
  legacyBucket: string,
  scopeText: string,
  lineDescriptions: string[],
  rules: PermitRequirementRule[],
): Map<PermitType, DetectedPermit> {
  const out = new Map<PermitType, DetectedPermit>();
  for (const rule of rules) {
    if (!rule.isActive) continue;
    const rpt = NORM(rule.propertyType);
    if (rpt !== "any" && rpt !== legacyBucket) continue;

    const triggers: string[] = [];
    for (const keyword of rule.scopeKeywords) {
      const k = NORM(keyword);
      if (!k) continue;
      if (scopeText.includes(k)) triggers.push(`scope:${keyword}`);
      else for (const ld of lineDescriptions) if (ld.includes(k)) { triggers.push(`line:${keyword}`); break; }
    }
    if (triggers.length === 0) continue;

    const existing = out.get(rule.permitType);
    if (existing) {
      const merged = new Set([...existing.triggeringScopeItems, ...triggers]);
      existing.triggeringScopeItems = Array.from(merged);
    } else {
      out.set(rule.permitType, {
        permitType: rule.permitType,
        rationale: rule.rationale,
        leadTimeDays: rule.leadTimeDays,
        triggeringScopeItems: Array.from(new Set(triggers)),
      });
    }
  }
  return out;
}

/**
 * 3D.1.5 structured detector. Combines legacy keyword rules with category-
 * driven attribute rules. Returns permits + advisories.
 */
export function detectRequiredPermitsStructured(
  ctx: DetectionContext,
  requirementRules: PermitRequirementRule[],
  attributeRules: PropertyAttributeRule[] = [],
): DetectionResult {
  const text = NORM((ctx.scopeSummary ?? "").trim());
  const lines = ctx.lineItems.map((l) => NORM(l.description ?? ""));
  const legacyBucket = legacyPropertyType(ctx.propertyCategory);

  // 1) Legacy keyword-driven rules.
  const out = applyRequirementRules(legacyBucket, text, lines, requirementRules);

  // 2) Penthouse + structural → BCA Building Works (NOT HDB).
  const hasStructural = hitsAny(text, lines, STRUCTURAL_KEYWORDS).length > 0;
  if (ctx.propertyCategory === "penthouse" && hasStructural) {
    out.set("bca_building_works", {
      permitType: "bca_building_works",
      rationale: "Penthouse structural alteration — BCA Building Works permit required.",
      leadTimeDays: 30,
      triggeringScopeItems: hitsAny(text, lines, STRUCTURAL_KEYWORDS),
    });
    // Drop any HDB permits that may have been added accidentally for a penthouse.
    out.delete("hdb_renovation_permit");
    out.delete("hdb_permit_to_renovate");
  }

  // 3) Attribute-rules: category-driven permit triggers + MCST/URA flags.
  for (const r of attributeRules) {
    if (!r.active) continue;
    if (r.propertyCategory !== ctx.propertyCategory) continue;
    if (r.hdbSubtype && r.hdbSubtype !== ctx.hdbSubtype) continue;
    if (r.hdbRoomType && r.hdbRoomType !== ctx.hdbRoomType) continue;
    if (r.triggersPermitType && !out.has(r.triggersPermitType)) {
      // Only for structural-tinged scopes — otherwise an attribute-only
      // trigger would over-detect. Penthouse/landed both naturally route
      // through structural permits.
      const interesting = hasStructural
        || hitsAny(text, lines, ADDITION_KEYWORDS).length > 0
        || hitsAny(text, lines, ANY_RENO_KEYWORDS).length > 0;
      if (interesting) {
        out.set(r.triggersPermitType, {
          permitType: r.triggersPermitType,
          rationale: r.notes ?? `Triggered by ${r.propertyCategory} property attribute rule.`,
          leadTimeDays: r.structuralChangeLeadTimeDays ?? 21,
          triggeringScopeItems: [`category:${r.propertyCategory}`],
        });
      }
    }
  }

  // 4) Advisories.
  const advisories: PermitAdvisory[] = [];
  if (
    ctx.propertyCategory === "hdb"
    && ctx.hdbSubtype === "bto"
    && ctx.mopStatus === "within_mop"
    && hitsAny(text, lines, ANY_RENO_KEYWORDS).length > 0
  ) {
    advisories.push({
      kind: "mop_restriction",
      message: "HDB BTO within Minimum Occupation Period — renovation restrictions apply (no demolition of structural walls; non-structural works only).",
    });
  }
  // Conservation shophouse + any external work → URA.
  if (
    ctx.propertyCategory === "shophouse_commercial_conservation"
    && (hitsAny(text, lines, EXTERNAL_KEYWORDS).length > 0
        || hitsAny(text, lines, ADDITION_KEYWORDS).length > 0)
  ) {
    advisories.push({
      kind: "ura_conservation",
      message: "Conservation shophouse — URA approval required for external/façade work.",
    });
  }
  // GCB + addition → URA advisory.
  if (
    ctx.propertyCategory === "good_class_bungalow"
    && hitsAny(text, lines, ADDITION_KEYWORDS).length > 0
  ) {
    advisories.push({
      kind: "gcb_addition",
      message: "Good Class Bungalow addition — URA approval required.",
    });
  }
  // Cluster house OR strata-managed → MCST consultation advisory.
  if (
    (ctx.propertyCategory === "cluster_house" || ctx.strataManaged)
    && hitsAny(text, lines, ANY_RENO_KEYWORDS).length > 0
  ) {
    advisories.push({
      kind: "mcst_consult",
      message: "Strata-managed property — consult MCST/management before commencing works.",
    });
  }

  return { permits: Array.from(out.values()), advisories };
}

/**
 * Backwards-compatible thin wrapper. Used by verify-permits.ts and any
 * pure-detector unit tests written against the 3D.1 signature. The
 * returned shape is the bare permit list (no advisories).
 */
export function detectRequiredPermits(
  propertyType: string | null | undefined,
  scopeText: string | null | undefined,
  lineItems: LineItemForDetection[] = [],
  rules: PermitRequirementRule[],
): DetectedPermit[] {
  const text = NORM((scopeText ?? "").trim());
  const lines = lineItems.map((l) => NORM(l.description ?? ""));
  const legacyBucket = NORM((propertyType ?? "").trim());
  const out = applyRequirementRules(legacyBucket, text, lines, rules);
  return Array.from(out.values());
}
