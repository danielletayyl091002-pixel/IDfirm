export type DateRange = { fromIso: string; toIso: string };

export type SeriesPoint = { label: string; value: number };

export type BucketRow = { bucket: string; count: number; totalCents: number };

export type ReportResult<T> = {
  reportKey: string;
  generatedAtIso: string;
  durationMs: number;
  range: DateRange;
  data: T;
};

export const REPORT_KEYS = [
  "pipeline",
  "quote_win_rate",
  "ar_aging",
  "project_margin",
  "designer_productivity",
] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

export class ReportError extends Error {
  constructor(public code: "range_too_long" | "query_timeout" | "invalid_filters", message: string) {
    super(message);
  }
}
