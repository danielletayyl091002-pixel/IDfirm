import { redirect } from "next/navigation";
import Link from "next/link";
import { PackageCheck } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { listGrns } from "@/lib/db/queries/purchase-orders";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";

export default async function GrnsPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await listGrns(s.firmId);
  return (
    <div>
      <PageHeader
        title="Goods received"
        subtitle="Deliveries against purchase orders."
        actions={<Link href="/dashboard/procurement/goods-received/new"><Button>New GRN</Button></Link>}
      />
      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={PackageCheck}
            title="No goods-received notes yet"
            description="Record deliveries against a purchase order to enable 3-way matching on invoices."
            cta={<Link href="/dashboard/procurement/goods-received/new"><Button>New GRN</Button></Link>}
          />
        </ContentCard>
      ) : (
        <ContentCard>
          <Table>
            <TableHeader><TableRow><TableHead>GRN</TableHead><TableHead>PO</TableHead><TableHead>Received</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.id.slice(0, 8)}</TableCell>
                  <TableCell className="font-mono text-xs">{r.poId.slice(0, 8)}</TableCell>
                  <TableCell className="text-xs">{new Date(r.receivedAt).toLocaleString()}</TableCell>
                  <TableCell className="text-right"><Link href={`/api/procurement/grn/${r.id}/pdf`} className="text-xs text-muted-foreground underline-offset-2 hover:underline">PDF</Link></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ContentCard>
      )}
    </div>
  );
}
