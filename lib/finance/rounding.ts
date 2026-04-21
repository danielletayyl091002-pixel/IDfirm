/**
 * Half-up rounding (SG invoicing convention). Pure, integer-cents only.
 * computeDeposit splits total into deposit + remaining with exact sum.
 */

export function roundHalfUp(value: number, decimals = 0): number {
  if (!Number.isFinite(value)) throw new Error(`roundHalfUp: non-finite ${value}`);
  const factor = Math.pow(10, decimals);
  const scaled = value * factor;
  const rounded = scaled >= 0 ? Math.floor(scaled + 0.5) : -Math.floor(-scaled + 0.5);
  return rounded / factor;
}

export function computeDeposit(totalCents: number, depositPctBps: number): {
  depositCents: number;
  remainingCents: number;
} {
  if (!Number.isInteger(totalCents) || totalCents < 0) throw new Error("computeDeposit: totalCents must be non-negative integer");
  if (!Number.isInteger(depositPctBps) || depositPctBps < 0 || depositPctBps > 10_000) throw new Error("computeDeposit: depositPctBps must be 0..10000");
  const depositCents = roundHalfUp((totalCents * depositPctBps) / 10_000);
  const remainingCents = totalCents - depositCents;
  if (depositCents + remainingCents !== totalCents) throw new Error("computeDeposit: invariant violated");
  return { depositCents, remainingCents };
}
