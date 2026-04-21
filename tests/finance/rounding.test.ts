import { describe, it, expect } from "vitest";
import { roundHalfUp, computeDeposit } from "@/lib/finance/rounding";
import { escape } from "@/lib/text/escape";

describe("roundHalfUp", () => {
  it("halves round up", () => {
    expect(roundHalfUp(0.5)).toBe(1);
    expect(roundHalfUp(1.5)).toBe(2);
    expect(roundHalfUp(2.5)).toBe(3);
  });
  it("rounds 0.4 down to 0", () => expect(roundHalfUp(0.4)).toBe(0));
  it("negative halves round away from zero", () => expect(roundHalfUp(-0.5)).toBe(-1));
  it("supports decimals", () => expect(roundHalfUp(1.235, 2)).toBe(1.24));
});

describe("computeDeposit", () => {
  it("20% of 100 = 20 + 80", () => expect(computeDeposit(100, 2000)).toEqual({ depositCents: 20, remainingCents: 80 }));
  it("30% of 1000 = 300 + 700", () => expect(computeDeposit(1000, 3000)).toEqual({ depositCents: 300, remainingCents: 700 }));
  it("fuzz 1000× invariant", () => {
    for (let i = 0; i < 1000; i++) {
      const total = Math.floor(Math.random() * 100_000_000);
      const pct = Math.floor(Math.random() * 10_001);
      const r = computeDeposit(total, pct);
      expect(r.depositCents + r.remainingCents, `total=${total} pct=${pct}`).toBe(total);
    }
  });
  it("rejects non-integer", () => expect(() => computeDeposit(100.5, 2000)).toThrow());
  it("rejects negative total", () => expect(() => computeDeposit(-1, 2000)).toThrow());
  it("rejects out-of-range pct", () => {
    expect(() => computeDeposit(100, 10_001)).toThrow();
    expect(() => computeDeposit(100, -1)).toThrow();
  });
});

describe("escape", () => {
  it("escapes &, <, >, \"", () => {
    expect(escape('Tan & Co <script>"x"</script>')).toBe("Tan &amp; Co &lt;script&gt;&quot;x&quot;&lt;/script&gt;");
  });
  it("null → empty", () => expect(escape(null)).toBe(""));
});
