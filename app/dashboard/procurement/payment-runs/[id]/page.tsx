import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { withFirm } from "@/lib/db/client";
import { paymentRuns, paymentRunItems, supplierInvoices } from "@/lib/db/schema";
import { eq, inArray } from "drizzle-orm";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { EntityPanels } from "@/components/linked-entities/entity-panels";
import { ExecuteButton } from "./execute-button";

export default async function PRDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const data = await withFirm(s.firmId, async (tx) => {
    const [pr] = await tx.select().from(paymentRuns).where(eq(paymentRuns.id, id));
    if (!pr) return null;
    const items = await tx.select().from(paymentRunItems).where(eq(paymentRunItems.paymentRunId, id));
    const siIds = items.map((i) => i.supplierInvoiceId);
    const sis = siIds.length > 0 ? await tx.select().from(supplierInvoices).where(inArray(supplierInvoices.id, siIds)) : [];
    return { pr, items, sis };
  });
  if (!data) notFound();
  return (
    <div className="space-y-4">
      <Link href="/dashboard/procurement/payment-runs" className="text-xs text-muted-foreground hover:underline">← All runs</Link>
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Payment run {data.pr.id.slice(0, 8)}</h1>
          <p className="text-sm text-muted-foreground">Scheduled {new Date(data.pr.scheduledFor).toLocaleDateString()} · status {data.pr.status} · total SGD {centsToSgd(data.pr.totalCents)}</p>
        </div>
        <ExecuteButton runId={data.pr.id} status={data.pr.status} />
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>Invoice #</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.items.map((i) => {
              const si = data.sis.find((s2) => s2.id === i.supplierInvoiceId);
              return (
                <TableRow key={i.id}>
                  <TableCell className="font-mono text-xs">{si?.invoiceNumber ?? i.supplierInvoiceId.slice(0, 8)}</TableCell>
                  <TableCell>{i.status}</TableCell>
                  <TableCell className="text-right font-mono">{centsToSgd(i.amountCents)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <EntityPanels firmId={s.firmId} entityType="payment_run" entityId={id} currentUserId={s.userId} className="mt-6" />
    </div>
  );
}
