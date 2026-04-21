import { describe, it, expect } from "vitest";
import { GST_RATE_BPS, gstForSubtotal, gstInclusiveSplit, quoteTotals } from "@/lib/finance/gst";

describe("GST_RATE_BPS", () => {
  it("is 900 (9%)", () => expect(GST_RATE_BPS).toBe(900));
});

describe("gstForSubtotal", () => {
  it("zero subtotal → zero gst", () => {
    expect(gstForSubtotal(0)).toEqual({ gstCents: 0, totalCents: 0 });
  });
  it("$100 → $9 GST, $109 total", () => {
    expect(gstForSubtotal(10_000)).toEqual({ gstCents: 900, totalCents: 10_900 });
  });
  it("rounds to nearest cent (half up)", () => {
    // 50 cents subtotal * 9% = 4.5 cents → rounds to 5.
    expect(gstForSubtotal(50)).toEqual({ gstCents: 5, totalCents: 55 });
  });
  it("rejects non-integer subtotal", () => {
    expect(() => gstForSubtotal(10.5)).toThrow();
  });
});

describe("gstInclusiveSplit", () => {
  it("round-trips: gstInclusiveSplit(gstForSubtotal(S).totalCents) ≈ S", () => {
    for (const s of [0, 100, 10_000, 54_500, 987_654]) {
      const { totalCents } = gstForSubtotal(s);
      const { subtotalCents, gstCents } = gstInclusiveSplit(totalCents);
      expect(subtotalCents + gstCents).toBe(totalCents);
      // round-trip may drift by 1 cent due to rounding; assert bound.
      expect(Math.abs(subtotalCents - s)).toBeLessThanOrEqual(1);
    }
  });
});

describe("quoteTotals", () => {
  it("sums lines and applies GST", () => {
    const r = quoteTotals([
      { qty: 2, unitPriceCents: 5_000, totalCents: 10_000 },
      { qty: 1, unitPriceCents: 15_000, totalCents: 15_000 },
    ]);
    expect(r.subtotalCents).toBe(25_000);
    expect(r.gstCents).toBe(2_250);
    expect(r.totalCents).toBe(27_250);
    expect(r.lineErrors).toEqual([]);
  });
  it("flags lines where qty*price != total", () => {
    const r = quoteTotals([
      { qty: 3, unitPriceCents: 100, totalCents: 999 },     // should be 300
      { qty: 2, unitPriceCents: 200, totalCents: 400 },     // ok
    ]);
    expect(r.lineErrors).toEqual([{ index: 0, expected: 300, got: 999 }]);
  });
});
