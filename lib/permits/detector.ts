/**
 * Pure permit detection. No DB. Given the property type, free-text scope
 * summary, and optional line items, returns a list of detection results
 * keyed by permit_type.
 *
 * The orchestrating function in lib/db/queries/permits.ts fetches the
 * permit_requirements rules and calls detectRequiredPermits — the pure
 * function below — so it remains unit-testable without a DB.
 */

import type { PermitType } from "@/lib/db/schema";

export type PermitRequirementRule = {
  id: string;
  propertyType: string; // 'hdb' | 'condo' | 'landed' | 'commercial' | 'any'
  permitType: PermitType;
  scopeKeywords: string[];
  rationale: string;
  leadTimeDays: number;
  isActive: boolean;
};

export type DetectedPermit = {
  permitType: PermitType;
  rationale: string;
  leadTimeDays: number;
  triggeringScopeItems: string[];
};

export type LineItemForDetection = {
  category: string | null;
  description: string;
};

const NORM = (s: string) => s.toLowerCase();

/**
 * Match a rule against the project context. A rule matches when:
 *   - propertyType matches (or rule.propertyType === 'any')
 *   - AND at least one scope_keyword appears in scopeText OR any line-item description.
 *
 * Triggering scope items: each scope_keyword that produced a hit is recorded,
 * along with the snippet (line description or "scope:<keyword>") that matched.
 */
export function detectRequiredPermits(
  propertyType: string | null | undefined,
  scopeText: string | null | undefined,
  lineItems: LineItemForDetection[] = [],
  rules: PermitRequirementRule[],
): DetectedPermit[] {
  const pt = NORM((propertyType ?? "").trim());
  const text = NORM((scopeText ?? "").trim());
  const lines = lineItems.map((l) => NORM(l.description ?? ""));

  const out = new Map<PermitType, DetectedPermit>();

  for (const rule of rules) {
    if (!rule.isActive) continue;
    const rpt = NORM(rule.propertyType);
    if (rpt !== "any" && rpt !== pt) continue;

    const triggers: string[] = [];
    for (const keyword of rule.scopeKeywords) {
      const k = NORM(keyword);
      if (!k) continue;
      if (text.includes(k)) triggers.push(`scope:${keyword}`);
      for (const ld of lines) {
        if (ld.includes(k)) {
          triggers.push(`line:${keyword}`);
          break;
        }
      }
    }
    if (triggers.length === 0) continue;

    // De-dupe per permit_type — first match wins, but accumulate triggers.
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

  return Array.from(out.values());
}
