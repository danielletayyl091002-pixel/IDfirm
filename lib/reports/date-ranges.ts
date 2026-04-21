/** Pure UTC date-range helpers. All return ISO strings — never Date objects. */

import type { DateRange } from "./types";
import { ReportError } from "./types";

const MS_DAY = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 730; // 2 years

export function lastNDays(n: number, now = new Date()): DateRange {
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const from = new Date(to.getTime() - n * MS_DAY);
  return { fromIso: from.toISOString(), toIso: to.toISOString() };
}

export function monthRange(yyyyMm: string): DateRange {
  const m = /^(\d{4})-(\d{2})$/.exec(yyyyMm);
  if (!m) throw new ReportError("invalid_filters", `monthRange: bad format ${yyyyMm}`);
  const y = Number(m[1]), mo = Number(m[2]);
  const from = new Date(Date.UTC(y, mo - 1, 1));
  const to = new Date(Date.UTC(y, mo, 1));
  return { fromIso: from.toISOString(), toIso: to.toISOString() };
}

export function quarterRange(yyyyQq: string): DateRange {
  const m = /^(\d{4})-Q([1-4])$/.exec(yyyyQq);
  if (!m) throw new ReportError("invalid_filters", `quarterRange: bad format ${yyyyQq}`);
  const y = Number(m[1]), q = Number(m[2]);
  const from = new Date(Date.UTC(y, (q - 1) * 3, 1));
  const to = new Date(Date.UTC(y, q * 3, 1));
  return { fromIso: from.toISOString(), toIso: to.toISOString() };
}

/** Singapore fiscal year = calendar year, but allow any start month. */
export function fiscalYearRange(year: number, startMonth = 1): DateRange {
  const from = new Date(Date.UTC(year, startMonth - 1, 1));
  const to = new Date(Date.UTC(year + 1, startMonth - 1, 1));
  return { fromIso: from.toISOString(), toIso: to.toISOString() };
}

export function assertRange(r: DateRange): void {
  const from = Date.parse(r.fromIso);
  const to = Date.parse(r.toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to)) throw new ReportError("invalid_filters", "bad ISO");
  if (to < from) throw new ReportError("invalid_filters", "to < from");
  if ((to - from) / MS_DAY > MAX_RANGE_DAYS) throw new ReportError("range_too_long", `max ${MAX_RANGE_DAYS} days`);
}
