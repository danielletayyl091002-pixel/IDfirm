import { z } from "zod";

/**
 * Hard cap on how many rows a single bulk action may touch. 100 is chosen to
 * (a) fit comfortably within one DB statement, (b) give a hard denial when a
 * runaway client/operator hits the endpoint, and (c) stay well under
 * Postgres parameter limits (~32k bound vars per query).
 */
export const BULK_MAX = 100;

export const BulkIdsSchema = z.array(z.string().uuid()).min(1).max(BULK_MAX);

export type BulkResult =
  | { ok: true; affected: number }
  | { ok: false; error: "validation" | "too_many" | "empty"; details?: string };

/**
 * Standard return shape for server actions that perform bulk operations.
 * Keep `error` as a wide string union so FK-constraint / tx-error branches
 * can be added without breaking call sites.
 */
export type BulkActionRes =
  | { ok: true; affected: number }
  | { ok: false; error: string; details: string };

export function bulkFkOrDbError(e: unknown): BulkActionRes {
  const msg = e instanceof Error ? e.message : "unknown";
  const fk = /foreign key|violates|23503/i.test(msg);
  return {
    ok: false,
    error: fk ? "fk_constraint" : "db_error",
    details: fk
      ? "One or more rows are referenced by other records. Remove one-by-one to identify which."
      : msg,
  };
}

export function parseBulkIds(raw: unknown): { ok: true; ids: string[] } | { ok: false; error: "validation" | "too_many" | "empty"; details: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "validation", details: "expected array of UUIDs" };
  if (raw.length === 0) return { ok: false, error: "empty", details: "no rows selected" };
  if (raw.length > BULK_MAX) return { ok: false, error: "too_many", details: `max ${BULK_MAX} per request, got ${raw.length}` };
  const parsed = BulkIdsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "validation", details: parsed.error.issues.map((i) => i.message).join("; ") };
  return { ok: true, ids: parsed.data };
}
