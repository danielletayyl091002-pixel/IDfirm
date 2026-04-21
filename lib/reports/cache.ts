/**
 * In-process LRU cache for report results. Keyed by (firmId, reportKey, filtersHash).
 * 60s TTL. Phase 3 swap: Redis. Call site is `getOrCompute(...)`.
 */

import { createHash } from "node:crypto";
import { LRUCache } from "lru-cache";

const CACHE_TTL_MS = 60 * 1000;
const store = new LRUCache<string, object>({ max: 500, ttl: CACHE_TTL_MS });

export function cacheKey(firmId: string, reportKey: string, filters: unknown): string {
  const h = createHash("sha256").update(JSON.stringify(filters ?? {})).digest("base64url").slice(0, 12);
  return `${firmId}:${reportKey}:${h}`;
}

export async function getOrCompute<T>(
  key: string,
  compute: () => Promise<T>,
  opts: { fresh?: boolean } = {},
): Promise<{ value: T; fromCache: boolean }> {
  if (!opts.fresh) {
    const hit = store.get(key) as T | undefined;
    if (hit !== undefined) return { value: hit, fromCache: true };
  }
  const v = await compute();
  store.set(key, v as object);
  return { value: v, fromCache: false };
}

export function __resetReportCacheForTests(): void { store.clear(); }
