import { redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { listPurchaseOrders } from "@/lib/db/queries/purchase-orders";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";

export default async function POsPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await listPurchaseOrders(s.firmId);
  return (
    <div>
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Purchase orders</h1>
        </div>
        <Link href="/dashboard/procurement/purchase-orders/new" className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">New PO</Link>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>PO #</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">No POs yet.</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-mono text-xs"><Link href={`/dashboard/procurement/purchase-orders/${r.id}`} className="underline">{r.poNumber ?? r.id.slice(0, 8)}</Link></TableCell>
                <TableCell>{r.vendorName ?? "—"}</TableCell>
                <TableCell>{r.status}</TableCell>
                <TableCell className="text-right font-mono">{centsToSgd(r.totalCents)}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</TableCell>
                <TableCell className="text-right">
                  <Link href={`/api/procurement/po/${r.id}/pdf`} className="text-sm underline">PDF</Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
