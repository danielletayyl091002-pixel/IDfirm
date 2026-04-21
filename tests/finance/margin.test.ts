import { describe, it, expect } from "vitest";
import { computeMargin, revalidateMargin } from "@/lib/finance/margin";

describe("computeMargin", () => {
  it("empty → zero margin, not NaN", () => {
    expect(computeMargin([])).toEqual({ revenueCents: 0, costCents: 0, marginPctBps: 0 });
  });
  it("classic 30% margin", () => {
    // revenue 10000, cost 7000 → margin = 3000/10000 = 30% = 3000 bps.
    expect(computeMargin([{ qty: 1, unitPriceCents: 10_000, unitCostCents: 7_000 }])).toEqual({
      revenueCents: 10_000,
      costCents: 7_000,
      marginPctBps: 3_000,
    });
  });
  it("sums rows", () => {
    const r = computeMargin([
      { qty: 2, unitPriceCents: 500, unitCostCents: 300 },    // rev 1000, cost 600
      { qty: 1, unitPriceCents: 1_000, unitCostCents: 400 },  // rev 1000, cost 400
    ]);
    // total rev 2000, cost 1000, margin 50%
    expect(r).toEqual({ revenueCents: 2_000, costCents: 1_000, marginPctBps: 5_000 });
  });
  it("rejects non-integer inputs", () => {
    expect(() => computeMargin([{ qty: 1.5, unitPriceCents: 100, unitCostCents: 50 }])).toThrow();
  });
});

describe("revalidateMargin", () => {
  it("accepts matching client claim", () => {
    const r = revalidateMargin([{ qty: 1, unitPriceCents: 10_000, unitCostCents: 7_000 }], 3_000);
    expect(r.ok).toBe(true);
    expect(r.serverMarginBps).toBe(3_000);
  });
  it("rejects mismatched client claim", () => {
    const r = revalidateMargin([{ qty: 1, unitPriceCents: 10_000, unitCostCents: 7_000 }], 4_000);
    expect(r.ok).toBe(false);
    expect(r.serverMarginBps).toBe(3_000);
    expect(r.clientMarginBps).toBe(4_000);
  });
});
