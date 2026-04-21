/**
 * Margin math. Pure, integer-cents only. The server uses this to
 * re-validate any margin field sent from the client — never trust the
 * client's computed margin, always recompute server-side.
 */

export type LineCostBasis = {
  qty: number;
  unitPriceCents: number;    // what the client pays
  unitCostCents: number;     // what the firm pays the supplier / labor
};

/**
 * Given line cost basis per row, return total revenue, total cost, and
 * margin in basis points. Margin in bps = (revenue - cost) * 10000 / revenue.
 * When revenue is 0, margin is 0 (not NaN) — caller treats that as "check me".
 */
export function computeMargin(lines: LineCostBasis[]): {
  revenueCents: number;
  costCents: number;
  marginPctBps: number;
} {
  let revenueCents = 0;
  let costCents = 0;
  for (const l of lines) {
    if (!Number.isInteger(l.qty) || !Number.isInteger(l.unitPriceCents) || !Number.isInteger(l.unitCostCents)) {
      throw new Error("All margin inputs must be integers.");
    }
    revenueCents += l.qty * l.unitPriceCents;
    costCents += l.qty * l.unitCostCents;
  }
  const marginPctBps = revenueCents === 0 ? 0 : Math.round(((revenueCents - costCents) * 10_000) / revenueCents);
  return { revenueCents, costCents, marginPctBps };
}

/**
 * Server-side revalidation: recompute margin from trusted line-item costs,
 * compare to a client-supplied value. Returns {ok, serverBps, clientBps}.
 */
export function revalidateMargin(lines: LineCostBasis[], clientMarginBps: number): {
  ok: boolean;
  serverMarginBps: number;
  clientMarginBps: number;
} {
  const { marginPctBps: serverMarginBps } = computeMargin(lines);
  return { ok: serverMarginBps === clientMarginBps, serverMarginBps, clientMarginBps };
}
