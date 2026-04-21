/**
 * Sliding-window limiter backed by LRU (bounded memory). Phase 2 upgrade:
 * swap the store for Redis without touching call sites — signature stays
 * checkRate(key, limit, windowMs).
 */

import { LRUCache } from "lru-cache";

const PER_KEY_MAX = 256;
const store = new LRUCache<string, number[]>({ max: 10_000, ttl: 60 * 60 * 1000 });

export function checkRate(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const start = now - windowMs;
  const recent = (store.get(key) ?? []).filter((t) => t >= start);
  if (recent.length >= limit) return { allowed: false, retryAfterMs: recent[0]! + windowMs - now };
  recent.push(now);
  if (recent.length > PER_KEY_MAX) recent.splice(0, recent.length - PER_KEY_MAX);
  store.set(key, recent);
  return { allowed: true, retryAfterMs: 0 };
}

export function __resetRateLimitForTests(): void { store.clear(); }
