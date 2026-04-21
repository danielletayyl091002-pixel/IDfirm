import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { withFirm } from "@/lib/db/client";
import { supplierInvoices, vendors } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { NewPaymentRunForm } from "./form";

export default async function NewPRPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await withFirm(s.firmId, (tx) =>
    tx.select({
      id: supplierInvoices.id, invoiceNumber: supplierInvoices.invoiceNumber,
      vendorName: vendors.name, totalCents: supplierInvoices.totalCents,
    }).from(supplierInvoices)
      .leftJoin(vendors, eq(vendors.id, supplierInvoices.vendorId))
      .where(eq(supplierInvoices.status, "approved")),
  );
  void and;
  return <NewPaymentRunForm approved={rows.map((r) => ({ id: r.id, number: r.invoiceNumber ?? r.id.slice(0, 8), vendor: r.vendorName ?? "", totalCents: r.totalCents }))} />;
}
