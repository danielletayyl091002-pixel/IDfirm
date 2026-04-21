/**
 * Dev-grade in-memory rate limiter. Per-key sliding window; resets on
 * process restart. For Phase 2 swap to a Redis-backed implementation —
 * the call site (checkRate) stays the same.
 */

const store = new Map<string, number[]>();

export function checkRate(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const windowStart = now - windowMs;
  const recent = (store.get(key) ?? []).filter((t) => t >= windowStart);
  if (recent.length >= limit) {
    const oldest = recent[0]!;
    return { allowed: false, retryAfterMs: oldest + windowMs - now };
  }
  recent.push(now);
  store.set(key, recent);
  return { allowed: true, retryAfterMs: 0 };
}
