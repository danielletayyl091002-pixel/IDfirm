import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listVendors } from "@/lib/db/queries/vendors";
import { withFirm } from "@/lib/db/client";
import { purchaseOrders } from "@/lib/db/schema";
import { NewSupplierInvoiceForm } from "./form";

export default async function NewSIPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const [vendors, pos] = await Promise.all([
    listVendors(s.firmId),
    withFirm(s.firmId, (tx) => tx.select().from(purchaseOrders)),
  ]);
  return (
    <NewSupplierInvoiceForm
      vendors={vendors.map((v) => ({ id: v.id, name: v.name }))}
      pos={pos.map((p) => ({ id: p.id, poNumber: p.poNumber ?? p.id.slice(0, 8), vendorId: p.vendorId }))}
    />
  );
}
