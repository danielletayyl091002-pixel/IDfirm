/**
 * Advisory-locked per-(firm, year) sequential invoice numbering. Format:
 * <PREFIX>-<YYYY>-<0000-padded>. Access is firm-scoped via withFirm().
 */

import { sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";

export async function allocateInvoiceNumber(firmId: string, opts: { prefix: string; year?: number }): Promise<{ invoiceNumber: string; year: number; seq: number }> {
  const year = opts.year ?? new Date().getUTCFullYear();
  return withFirm(firmId, async (tx) => {
    await tx.execute(dsql`SELECT pg_advisory_xact_lock(hashtextextended(${`invoice_number:${firmId}:${year}`}, 0))`);
    const rows = await tx.execute(dsql`
      INSERT INTO invoice_number_sequences (firm_id, year, next_number)
      VALUES (${firmId}::uuid, ${year}, 2)
      ON CONFLICT (firm_id, year) DO UPDATE SET next_number = invoice_number_sequences.next_number + 1, updated_at = now()
      RETURNING next_number
    `);
    const returned = (rows as unknown as { next_number: number }[])[0]?.next_number ?? 2;
    const seq = returned - 1;
    return { invoiceNumber: `${opts.prefix}-${year}-${String(seq).padStart(4, "0")}`, year, seq };
  });
}
