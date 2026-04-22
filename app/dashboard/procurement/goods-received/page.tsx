import { redirect } from "next/navigation";
import Link from "next/link";
import { PackageCheck } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { listGrns } from "@/lib/db/queries/purchase-orders";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default async function GrnsPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await listGrns(s.firmId);
  return (
    <div>
      <div className="mb-4 flex items-end justify-between"><h1 className="text-2xl font-semibold">Goods received</h1><Link href="/dashboard/procurement/goods-received/new" className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">New GRN</Link></div>
      {rows.length === 0 ? (
        <div className="rounded-md border">
          <EmptyState
            icon={PackageCheck}
            title="No goods-received notes yet"
            description="Record deliveries against a purchase order to enable 3-way matching on invoices."
            cta={<Link href="/dashboard/procurement/goods-received/new"><Button>New GRN</Button></Link>}
          />
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>GRN</TableHead><TableHead>PO</TableHead><TableHead>Received</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.id.slice(0, 8)}</TableCell>
                  <TableCell className="font-mono text-xs">{r.poId.slice(0, 8)}</TableCell>
                  <TableCell className="text-xs">{new Date(r.receivedAt).toLocaleString()}</TableCell>
                  <TableCell className="text-right"><Link href={`/api/procurement/grn/${r.id}/pdf`} className="underline text-sm">PDF</Link></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
