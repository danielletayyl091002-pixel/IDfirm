import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listSupplierInvoices } from "@/lib/db/queries/supplier-invoices";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";

export default async function SIPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await listSupplierInvoices(s.firmId);
  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Supplier invoices</h1>
      <div className="rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>Invoice #</TableHead><TableHead>Vendor</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Match</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">None yet.</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.invoiceNumber}</TableCell>
                <TableCell>{r.vendorName ?? "—"}</TableCell>
                <TableCell>{r.status}</TableCell>
                <TableCell className="text-right font-mono">{centsToSgd(r.totalCents)}</TableCell>
                <TableCell className="text-xs">{r.matchSource}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
