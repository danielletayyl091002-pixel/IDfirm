import { describe, it, expect } from "vitest";
import { lastNDays, monthRange, quarterRange, fiscalYearRange, assertRange } from "@/lib/reports/date-ranges";
import { ReportError } from "@/lib/reports/types";

describe("date-ranges", () => {
  it("lastNDays(90) returns ~90 days", () => {
    const ref = new Date("2026-04-21T12:00:00Z");
    const r = lastNDays(90, ref);
    const diff = Date.parse(r.toIso) - Date.parse(r.fromIso);
    expect(diff / (24 * 3600 * 1000)).toBeCloseTo(90, 0);
  });
  it("monthRange('2026-04') covers full April UTC", () => {
    expect(monthRange("2026-04")).toEqual({ fromIso: "2026-04-01T00:00:00.000Z", toIso: "2026-05-01T00:00:00.000Z" });
  });
  it("monthRange rejects bad format", () => expect(() => monthRange("April")).toThrow(ReportError));
  it("quarterRange('2026-Q2') = Apr-Jul", () => {
    const r = quarterRange("2026-Q2");
    expect(r.fromIso.startsWith("2026-04-01")).toBe(true);
    expect(r.toIso.startsWith("2026-07-01")).toBe(true);
  });
  it("fiscalYearRange default (Jan start)", () => {
    const r = fiscalYearRange(2026);
    expect(r.fromIso.startsWith("2026-01-01")).toBe(true);
    expect(r.toIso.startsWith("2027-01-01")).toBe(true);
  });
  it("assertRange rejects 3-year span with range_too_long", () => {
    const r = { fromIso: "2023-01-01T00:00:00.000Z", toIso: "2026-01-01T00:00:00.000Z" };
    expect(() => assertRange(r)).toThrow(ReportError);
  });
  it("assertRange accepts exactly 2 years", () => {
    const r = { fromIso: "2024-04-21T00:00:00.000Z", toIso: "2026-04-21T00:00:00.000Z" };
    expect(() => assertRange(r)).not.toThrow();
  });
  it("assertRange rejects to < from", () => {
    const r = { fromIso: "2026-04-01T00:00:00.000Z", toIso: "2026-03-01T00:00:00.000Z" };
    expect(() => assertRange(r)).toThrow();
  });
});
