/**
 * Singapore GST math. Pure, deterministic, integer-cents only.
 * Never compute GST in an LLM prompt — per BACKLOG Phase 1 rule, every
 * tax-relevant figure flows through this module.
 *
 * Reference: IRAS, GST on standard-rated supplies.
 */

/** GST rate in basis points. 9% = 900 bps (Singapore from 1 Jan 2024). */
export const GST_RATE_BPS = 900;

/**
 * Given a subtotal in cents, return {gst_cents, total_cents}.
 * Uses banker-style rounding via Math.round (JS default is half-to-even
 * on Number.toFixed in some engines, but Math.round on integers rounds
 * half up — good enough for cents). Never produces a fractional cent.
 */
export function gstForSubtotal(subtotalCents: number): { gstCents: number; totalCents: number } {
  assertInteger(subtotalCents, "subtotalCents");
  const gstCents = Math.round((subtotalCents * GST_RATE_BPS) / 10_000);
  return { gstCents, totalCents: subtotalCents + gstCents };
}

/**
 * Inverse: given a GST-inclusive total, split into {subtotal, gst}.
 * subtotal = total / (1 + rate).  cents-safe: subtotal = round(total * 10000 / (10000 + rate))
 */
export function gstInclusiveSplit(totalCents: number): { subtotalCents: number; gstCents: number } {
  assertInteger(totalCents, "totalCents");
  const subtotalCents = Math.round((totalCents * 10_000) / (10_000 + GST_RATE_BPS));
  return { subtotalCents, gstCents: totalCents - subtotalCents };
}

/**
 * Sum a list of line items (already inclusive of their own markup) and
 * return a full quote total. Line total must equal qty * unit_price,
 * validated here — the LLM is not trusted to multiply.
 */
export function quoteTotals(lines: { qty: number; unitPriceCents: number; totalCents: number }[]): {
  subtotalCents: number;
  gstCents: number;
  totalCents: number;
  lineErrors: { index: number; expected: number; got: number }[];
} {
  const lineErrors: { index: number; expected: number; got: number }[] = [];
  let subtotalCents = 0;
  lines.forEach((l, i) => {
    assertInteger(l.qty, `lines[${i}].qty`);
    assertInteger(l.unitPriceCents, `lines[${i}].unitPriceCents`);
    assertInteger(l.totalCents, `lines[${i}].totalCents`);
    const expected = l.qty * l.unitPriceCents;
    if (expected !== l.totalCents) {
      lineErrors.push({ index: i, expected, got: l.totalCents });
    }
    subtotalCents += l.totalCents;
  });
  const { gstCents, totalCents } = gstForSubtotal(subtotalCents);
  return { subtotalCents, gstCents, totalCents, lineErrors };
}

function assertInteger(n: number, name: string) {
  if (!Number.isInteger(n)) throw new Error(`${name} must be an integer, got ${n}`);
}
