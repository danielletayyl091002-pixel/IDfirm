import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { withFirm } from "@/lib/db/client";
import { invoices, firms as firmsT, projects as projectsT, clients as clientsT } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { renderInvoiceBuffer } from "@/lib/pdf/invoice";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getDevSession();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { id } = await params;
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return NextResponse.json({ error: "invalid_id" }, { status: 400 });

  const row = await withFirm(session.firmId, async (tx) => {
    const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, parsed.data));
    if (!invoice) return null;
    const [firmRow] = await tx.select().from(firmsT).where(eq(firmsT.id, session.firmId));
    const [projectRow] = await tx.select().from(projectsT).where(eq(projectsT.id, invoice.projectId));
    const [clientRow] = projectRow ? await tx.select().from(clientsT).where(eq(clientsT.id, projectRow.clientId)) : [undefined];
    return { invoice, firmRow, clientRow };
  });
  if (!row || !row.invoice || !row.firmRow || !row.clientRow) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { invoice, firmRow, clientRow } = row;
  const buf = await renderInvoiceBuffer({
    firm: { name: firmRow.name, uen: firmRow.uen, invoicePrefix: firmRow.invoiceNumberPrefix },
    client: { name: clientRow.name, address: clientRow.address },
    invoice: {
      number: invoice.invoiceNumber ?? "(unallocated)", type: invoice.type, status: invoice.status,
      amountCents: invoice.amountCents, gstCents: invoice.gstCents, totalCents: invoice.totalCents,
      issuedAt: invoice.createdAt, dueDate: invoice.dueDate,
      paymentMethod: invoice.paymentMethod, paymentReference: invoice.paymentReference,
    },
  });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="invoice-${invoice.invoiceNumber ?? invoice.id.slice(0, 8)}.pdf"`,
    },
  });
}
