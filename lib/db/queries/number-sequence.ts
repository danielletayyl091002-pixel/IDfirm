/**
 * Firm-scoped, type-scoped, year-scoped sequential number allocator.
 * Types: 'INV' (invoices), 'PO' (purchase orders), future 'GRN', etc.
 * Advisory lock per (firm, type, year) serialises concurrent callers.
 *
 * Format returned: "<PREFIX>-<TYPE>-<YYYY>-<0000-padded>" (for type != INV)
 * or "<PREFIX>-<YYYY>-<0000-padded>"                      (for type == INV,
 * backwards-compatible with Phase 1 invoice format).
 */

import { sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";

export type NumberType = "INV" | "PO" | "GRN";

export async function nextNumber(
  firmId: string,
  type: NumberType,
  opts: { prefix: string; year?: number },
): Promise<{ number: string; year: number; seq: number }> {
  const year = opts.year ?? new Date().getUTCFullYear();
  return withFirm(firmId, async (tx) => {
    await tx.execute(dsql`
      SELECT pg_advisory_xact_lock(hashtextextended(${`num_seq:${firmId}:${type}:${year}`}, 0))
    `);
    const rows = await tx.execute(dsql`
      INSERT INTO number_sequences (firm_id, type, year, next_number)
      VALUES (${firmId}::uuid, ${type}, ${year}, 2)
      ON CONFLICT (firm_id, type, year) DO UPDATE
        SET next_number = number_sequences.next_number + 1, updated_at = now()
      RETURNING next_number
    `);
    const returned = (rows as unknown as { next_number: number }[])[0]?.next_number ?? 2;
    const seq = returned - 1;
    const padded = String(seq).padStart(4, "0");
    const formatted = type === "INV"
      ? `${opts.prefix}-${year}-${padded}`
      : `${opts.prefix}-${type}-${year}-${padded}`;
    return { number: formatted, year, seq };
  });
}

/** Back-compat wrapper — same signature as the old allocateInvoiceNumber. */
export async function allocateInvoiceNumber(firmId: string, opts: { prefix: string; year?: number }): Promise<{ invoiceNumber: string; year: number; seq: number }> {
  const r = await nextNumber(firmId, "INV", opts);
  return { invoiceNumber: r.number, year: r.year, seq: r.seq };
}
