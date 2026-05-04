import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { getInvoiceWithRelations } from "@/lib/db/queries/invoices";
import { withFirm } from "@/lib/db/client";
import { events } from "@/lib/db/schema";
import { and, eq, desc } from "drizzle-orm";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { InvoiceStatusPill } from "../_parts/status-pill";
import { InvoiceActionsPanel } from "./_parts/actions-panel";

export default async function InvoiceDetailPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  const data = await getInvoiceWithRelations(s.firmId, id);
  if (!data) notFound();
  const { invoice, projectName, clientId, clientName, balanceCents } = data;
  const canEdit = hasPermission(s, "INVOICE_EDIT");
  const canCancel = hasPermission(s, "INVOICE_CANCEL");

  const evts = await withFirm(s.firmId, async (tx) =>
    tx.select().from(events)
      .where(and(eq(events.subjectType, "invoice"), eq(events.subjectId, id)))
      .orderBy(desc(events.occurredAt))
      .limit(50));

  const isCancelled = invoice.status === "cancelled";
  const isOverdue = invoice.status === "sent" && balanceCents > 0
    && invoice.dueDate !== null && invoice.dueDate < new Date();

  return (
    <div className={`space-y-6 ${isCancelled ? "opacity-75" : ""}`}>
      <div>
        <Link href="/dashboard/invoices" className="text-xs text-muted-foreground hover:underline">← All invoices</Link>
        <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold">
          <span className="font-mono">{invoice.invoiceNumber ?? invoice.id.slice(0, 8)}</span>
          <InvoiceStatusPill status={invoice.status} isOverdue={isOverdue} />
        </h1>
        <p className="text-sm text-muted-foreground">
          {invoice.type} · {projectName ? <Link href={`/dashboard/projects/${invoice.projectId}` as never} className="hover:underline">{projectName}</Link> : "—"}
          {clientId && clientName && (
            <> · <Link href={`/dashboard/clients/${clientId}` as never} className="hover:underline">{clientName}</Link></>
          )}
        </p>
      </div>

      <ContentCard>
        <ContentCardBody>
          <div className="grid grid-cols-3 gap-6 text-sm">
            <Stat label="Total" value={centsToSgd(invoice.totalCents)} />
            <Stat label="Paid" value={centsToSgd(invoice.paidAmountCents)} />
            <Stat
              label="Balance"
              value={centsToSgd(balanceCents)}
              tone={balanceCents > 0 ? (isOverdue ? "destructive" : "warning") : "muted"}
            />
            <Stat label="Due date" value={invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : "—"} />
            <Stat label="Sent at" value={invoice.paidAt ? "—" : (invoice.dueDate ? "—" : "—")} />
            <Stat label="Paid at" value={invoice.paidAt ? new Date(invoice.paidAt).toLocaleDateString() : "—"} />
            <Stat label="Subtotal" value={centsToSgd(invoice.amountCents)} />
            <Stat label="GST" value={centsToSgd(invoice.gstCents)} />
            <Stat label="Method · Ref" value={[invoice.paymentMethod, invoice.paymentReference].filter(Boolean).join(" · ") || "—"} />
          </div>
        </ContentCardBody>
      </ContentCard>

      {!isCancelled && (
        <ContentCard>
          <ContentCardBody>
            <div className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">Actions</div>
            <InvoiceActionsPanel
              invoiceId={invoice.id}
              status={invoice.status}
              totalCents={invoice.totalCents}
              paidAmountCents={invoice.paidAmountCents}
              balanceCents={balanceCents}
              canEdit={canEdit}
              canCancel={canCancel}
            />
          </ContentCardBody>
        </ContentCard>
      )}

      {evts.length > 0 && (
        <ContentCard>
          <ContentCardBody>
            <div className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">Activity</div>
            <ul className="space-y-2 text-sm">
              {evts.map((e) => (
                <li key={e.id} className="flex items-start gap-3">
                  <span className="w-44 font-mono text-xs text-muted-foreground">
                    {new Date(e.occurredAt).toLocaleString()}
                  </span>
                  <span>
                    <span className="font-medium">{e.name}</span>
                    {(() => {
                      const p = e.payload as Record<string, unknown> | null;
                      if (!p) return null;
                      if (typeof p.amountCents === "number") {
                        return <span className="ml-2 font-mono tabular-nums text-muted-foreground">{centsToSgd(p.amountCents as number)}</span>;
                      }
                      if (typeof p.reason === "string") {
                        return <span className="ml-2 text-muted-foreground">— {p.reason as string}</span>;
                      }
                      return null;
                    })()}
                  </span>
                </li>
              ))}
            </ul>
          </ContentCardBody>
        </ContentCard>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: {
  label: string;
  value: React.ReactNode;
  tone?: "destructive" | "warning" | "muted";
}) {
  const valueClass = tone === "destructive" ? "text-destructive" :
                     tone === "warning" ? "text-warning-foreground" :
                     tone === "muted" ? "text-muted-foreground" : "";
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-1 font-mono tabular-nums text-base ${valueClass}`}>{value}</div>
    </div>
  );
}
