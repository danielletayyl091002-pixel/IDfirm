import { redirect } from "next/navigation";
import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { listSupplierInvoices } from "@/lib/db/queries/supplier-invoices";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";

export default async function SIPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await listSupplierInvoices(s.firmId);
  return (
    <div>
      <PageHeader
        title="Supplier invoices"
        subtitle="3-way matching against POs and GRNs."
        actions={<Link href="/dashboard/procurement/supplier-invoices/new"><Button>New invoice</Button></Link>}
      />
      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={ReceiptText}
            title="No supplier invoices yet"
            description="Add an invoice to start 3-way matching (PO / GRN / invoice) and schedule payments."
            cta={<Link href="/dashboard/procurement/supplier-invoices/new"><Button>New invoice</Button></Link>}
          />
        </ContentCard>
      ) : (
        <ContentCard>
          <Table>
            <TableHeader><TableRow><TableHead>Invoice #</TableHead><TableHead>Vendor</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Match</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><Link href={`/dashboard/procurement/supplier-invoices/${r.id}`} className="font-medium text-primary underline-offset-2 hover:underline">{r.invoiceNumber}</Link></TableCell>
                  <TableCell>{r.vendorName ?? "—"}</TableCell>
                  <TableCell>{r.status}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{centsToSgd(r.totalCents)}</TableCell>
                  <TableCell className="text-xs">{r.matchSource}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ContentCard>
      )}
    </div>
  );
}
