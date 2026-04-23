import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { getGrnWithLines } from "@/lib/db/queries/purchase-orders";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EntityPanels } from "@/components/linked-entities/entity-panels";

export default async function GrnDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const data = await getGrnWithLines(s.firmId, id);
  if (!data) notFound();
  return (
    <div className="space-y-4">
      <Link href="/dashboard/procurement/goods-received" className="text-xs text-muted-foreground hover:underline">← All GRNs</Link>
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">GRN {data.grn.id.slice(0, 8)}</h1>
          <p className="text-sm text-muted-foreground">Against PO {data.po?.poNumber ?? data.grn.poId.slice(0, 8)} · received {new Date(data.grn.receivedAt).toLocaleString()}</p>
        </div>
        <a href={`/api/procurement/grn/${data.grn.id}/pdf`} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">PDF</a>
      </div>
      {data.grn.conditionNotes && <div className="rounded-md border bg-muted/30 p-3 text-sm">{data.grn.conditionNotes}</div>}
      <div className="rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>PO line id</TableHead><TableHead>Qty received</TableHead><TableHead>Condition</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell className="font-mono text-xs">{l.poLineId.slice(0, 8)}</TableCell>
                <TableCell>{l.qtyReceived}</TableCell>
                <TableCell>{l.condition}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <EntityPanels firmId={s.firmId} entityType="goods_received_note" entityId={id} currentUserId={s.userId} className="mt-6" />
    </div>
  );
}
