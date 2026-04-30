/**
 * Pure tier-rules logic for client lifecycle (Slice 3H-A.2).
 * No DB access — consumed by helpers, queries, and tests.
 */

import type { ClientTier } from "@/lib/db/schema";

export type TierThresholds = {
  vip_min_cents: number;
  standard_min_cents: number;
};

export type ResponseSlaByTier = {
  vip?: number;
  standard?: number;
  one_off?: number;
  prospect?: number;
};

export type ClientForTier = {
  lifetimeValueCents: number;
  projectCount: number;
  tierOverride: boolean;
};

export const DEFAULT_TIER_THRESHOLDS: TierThresholds = {
  vip_min_cents: 20_000_000,
  standard_min_cents: 5_000_000,
};

export const DEFAULT_RESPONSE_SLA: Required<ResponseSlaByTier> = {
  vip: 4,
  standard: 24,
  one_off: 48,
  prospect: 24,
};

/**
 * Compute the auto-tier for a client given firm thresholds. Pure: callers
 * must respect tier_override before persisting.
 */
export function computeTier(client: ClientForTier, thresholds: TierThresholds): ClientTier {
  const ltv = Number(client.lifetimeValueCents ?? 0);
  if (ltv >= thresholds.vip_min_cents) return "vip";
  if (ltv >= thresholds.standard_min_cents) return "standard";
  if ((client.projectCount ?? 0) >= 1) return "one_off";
  return "prospect";
}

/**
 * Whether `refreshClientMetrics` should re-derive tier. Manual overrides win.
 */
export function shouldAutoUpdate(client: { tierOverride: boolean }): boolean {
  return !client.tierOverride;
}

/**
 * Hours within which the firm aims to respond to a client of this tier.
 */
export function getResponseSLA(tier: ClientTier, sla: ResponseSlaByTier | null | undefined): number {
  const cfg = sla ?? {};
  const hours = cfg[tier];
  if (typeof hours === "number" && hours > 0) return hours;
  return DEFAULT_RESPONSE_SLA[tier] ?? 24;
}

/**
 * Coerce a stored jsonb thresholds blob into a typed shape with sane defaults.
 */
export function coerceThresholds(raw: unknown): TierThresholds {
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const vip = typeof o.vip_min_cents === "number" ? o.vip_min_cents : DEFAULT_TIER_THRESHOLDS.vip_min_cents;
    const std = typeof o.standard_min_cents === "number" ? o.standard_min_cents : DEFAULT_TIER_THRESHOLDS.standard_min_cents;
    return { vip_min_cents: vip, standard_min_cents: std };
  }
  return { ...DEFAULT_TIER_THRESHOLDS };
}

export function coerceResponseSla(raw: unknown): ResponseSlaByTier {
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const out: ResponseSlaByTier = {};
    for (const k of ["vip", "standard", "one_off", "prospect"] as const) {
      if (typeof o[k] === "number") out[k] = o[k] as number;
    }
    return out;
  }
  return { ...DEFAULT_RESPONSE_SLA };
}

export function coerceTouchpointDays(raw: unknown): number[] {
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const arr = o.days_after_handover;
    if (Array.isArray(arr) && arr.every((v) => typeof v === "number" && v > 0)) {
      return arr.map((v) => v as number);
    }
  }
  return [30, 60, 90, 180, 365];
}
