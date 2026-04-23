import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { and, eq, desc } from "drizzle-orm";
import { getDevSession } from "@/lib/auth/dev-login";
import { withFirm } from "@/lib/db/client";
import { contracts, quotes, invoices, projects } from "@/lib/db/schema";
import { listVariationsForQuote } from "@/lib/db/queries/variations";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EntityPanels } from "@/components/linked-entities/entity-panels";
import { centsToSgd } from "@/lib/utils";

export default async function ContractDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const data = await withFirm(s.firmId, async (tx) => {
    const [c] = await tx.select().from(contracts).where(eq(contracts.id, id));
    if (!c) return null;
    const [q] = await tx.select().from(quotes).where(eq(quotes.id, c.quoteId));
    const [p] = q ? await tx.select().from(projects).where(eq(projects.id, q.projectId)) : [undefined];
    const variationInvoices = q
      ? await tx.select().from(invoices).where(and(eq(invoices.projectId, q.projectId), eq(invoices.type, "variation"))).orderBy(desc(invoices.createdAt))
      : [];
    return { contract: c, quote: q ?? null, project: p ?? null, variationInvoices };
  });
  if (!data) notFound();
  const { contract, quote, project, variationInvoices } = data;
  const variations = quote ? await listVariationsForQuote(s.firmId, quote.id) : [];
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/dashboard/quotes/${quote?.id ?? ""}`} className="text-xs text-muted-foreground hover:underline">← back to quote</Link>
        <h1 className="mt-1 text-2xl font-semibold">Contract · {contract.status}</h1>
        <p className="text-sm text-muted-foreground">Project: {project?.name ?? "—"}</p>
      </div>
      <section className="rounded-lg border bg-card p-4">
        <div className="grid grid-cols-3 gap-4 text-sm">
          <div>
            <div className="text-xs text-muted-foreground">Original value</div>
            <div className="text-xl font-semibold">SGD {quote ? centsToSgd(quote.totalCents) : "—"}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Current value (incl. variations)</div>
            <div className="text-2xl font-bold">SGD {centsToSgd(contract.currentValueCents)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">GST (current)</div>
            <div className="text-xl font-semibold">SGD {centsToSgd(contract.currentGstCents)}</div>
          </div>
        </div>
        <div className="mt-4">
          <Link href={`/api/portal/${quote?.portalToken ?? ""}/contract`} className="text-xs underline">Signed contract PDF</Link>
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-end justify-between">
          <h2 className="text-sm font-semibold uppercase text-muted-foreground">Variations</h2>
          {quote && <Link href={`/dashboard/quotes/${quote.id}/variations`} className="text-xs underline">Manage variations →</Link>}
        </div>
        <div className="rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Accepted</TableHead></TableRow></TableHeader>
            <TableBody>
              {variations.length === 0 && <TableRow><TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">No variations.</TableCell></TableRow>}
              {variations.map((v, i) => (
                <TableRow key={v.id}>
                  <TableCell><Link href={`/dashboard/quotes/${v.id}`} className="underline">VO-{i + 1}</Link></TableCell>
                  <TableCell>{v.status}</TableCell>
                  <TableCell className="text-right font-mono">{centsToSgd(v.totalCents)}</TableCell>
                  <TableCell className="text-xs">{v.acceptedAt ? new Date(v.acceptedAt).toLocaleString() : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Variation invoices</h2>
        <div className="rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>Invoice #</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
            <TableBody>
              {variationInvoices.length === 0 && <TableRow><TableCell colSpan={3} className="py-6 text-center text-sm text-muted-foreground">None yet.</TableCell></TableRow>}
              {variationInvoices.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell className="font-mono">{inv.invoiceNumber}</TableCell>
                  <TableCell>{inv.status}</TableCell>
                  <TableCell className="text-right font-mono">{centsToSgd(inv.totalCents)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
      <EntityPanels firmId={s.firmId} entityType="contract" entityId={contract.id} currentUserId={s.userId} className="mt-6" />
    </div>
  );
}
