import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { getSupplierInvoiceWithMatch } from "@/lib/db/queries/supplier-invoices";
import { MatchWorkspace } from "./match-workspace";
import { EntityPanels } from "@/components/linked-entities/entity-panels";
import { centsToSgd } from "@/lib/utils";

export default async function SIDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const data = await getSupplierInvoiceWithMatch(s.firmId, id);
  if (!data) notFound();
  const { si, siLines, poLines, grnLines } = data;
  return (
    <div className="space-y-4">
      <Link href="/dashboard/procurement/supplier-invoices" className="text-xs text-muted-foreground hover:underline">← All supplier invoices</Link>
      <div>
        <h1 className="text-2xl font-semibold">{si.invoiceNumber}</h1>
        <p className="text-sm text-muted-foreground">
          Status: {si.status} · Total SGD {centsToSgd(si.totalCents)} · Match source: {si.matchSource}
        </p>
      </div>
      <MatchWorkspace
        invoiceId={si.id}
        status={si.status}
        matchResult={si.matchResult as Record<string, unknown> | null}
        siLines={siLines.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unit: l.unit, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents }))}
        poLines={poLines.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unit: l.unit, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents }))}
        grnLines={grnLines.map((l) => ({ id: l.id, poLineId: l.poLineId, qtyReceived: l.qtyReceived, condition: l.condition }))}
      />
      <EntityPanels firmId={s.firmId} entityType="supplier_invoice" entityId={id} currentUserId={s.userId} className="mt-6" />
    </div>
  );
}
