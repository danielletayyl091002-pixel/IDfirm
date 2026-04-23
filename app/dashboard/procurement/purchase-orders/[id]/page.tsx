import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDevSession } from "@/lib/auth/dev-login";
import { getPurchaseOrderWithLines } from "@/lib/db/queries/purchase-orders";
import { withFirm } from "@/lib/db/client";
import { events as eventsT, goodsReceivedNotes } from "@/lib/db/schema";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { EntityPanels } from "@/components/linked-entities/entity-panels";
import { PoActions } from "./actions-client";

export default async function PoDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const data = await getPurchaseOrderWithLines(s.firmId, id);
  if (!data) notFound();

  const history = await withFirm(s.firmId, (tx) =>
    tx.select().from(eventsT).where(eq(eventsT.subjectId, id)).orderBy(eventsT.occurredAt),
  );
  const grns = await withFirm(s.firmId, (tx) =>
    tx.select().from(goodsReceivedNotes).where(eq(goodsReceivedNotes.poId, id)),
  );

  return (
    <div className="space-y-6">
      <Link href="/dashboard/procurement/purchase-orders" className="text-xs text-muted-foreground hover:underline">← All POs</Link>
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">PO {data.po.poNumber ?? data.po.id.slice(0, 8)}</h1>
          <p className="text-sm text-muted-foreground">Vendor: {data.vendor?.name ?? "—"} · Status: {data.po.status}</p>
        </div>
        <div className="flex items-center gap-2">
          <a href={`/api/procurement/po/${data.po.id}/pdf`} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">PDF</a>
          <PoActions poId={data.po.id} status={data.po.status} />
        </div>
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Line items</h2>
        <div className="rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Description</TableHead><TableHead>Qty</TableHead><TableHead>Unit</TableHead><TableHead className="text-right">Unit price</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.lines.map((l, i) => (
                <TableRow key={l.id}>
                  <TableCell>{i + 1}</TableCell><TableCell>{l.description}</TableCell>
                  <TableCell>{l.qty}</TableCell><TableCell>{l.unit}</TableCell>
                  <TableCell className="text-right font-mono">{centsToSgd(l.unitPriceCents)}</TableCell>
                  <TableCell className="text-right font-mono">{centsToSgd(l.totalCents)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">GRN history</h2>
        {grns.length === 0 ? <p className="text-sm text-muted-foreground">No receipts yet.</p> : (
          <ul className="text-sm">
            {grns.map((g) => (
              <li key={g.id}><Link href={`/dashboard/procurement/goods-received/${g.id}`} className="underline">{g.id.slice(0, 8)}</Link> — received {new Date(g.receivedAt).toLocaleString()}</li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Timeline</h2>
        <ul className="space-y-1 text-sm">
          {history.map((e) => (
            <li key={e.id} className="flex gap-3">
              <span className="w-40 text-xs text-muted-foreground">{new Date(e.occurredAt).toLocaleString()}</span>
              <span>{e.name}</span>
            </li>
          ))}
        </ul>
      </section>
      <EntityPanels firmId={s.firmId} entityType="purchase_order" entityId={id} currentUserId={s.userId} className="mt-6" />
    </div>
  );
}
