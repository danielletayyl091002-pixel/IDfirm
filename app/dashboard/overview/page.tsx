import { redirect } from "next/navigation";
import Link from "next/link";
import {
  Boxes, Users, FileSignature, ShoppingCart, PackageCheck, ReceiptText,
  CalendarClock, FileText, Hammer,
} from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { countMaterials } from "@/lib/db/queries/materials";
import { countLabor } from "@/lib/db/queries/labor";
import { listLeads } from "@/lib/db/queries/leads";
import { listQuotes } from "@/lib/db/queries/quotes";
import { withFirm } from "@/lib/db/client";
import { purchaseOrders, supplierInvoices, paymentRunItems, events } from "@/lib/db/schema";
import { and, desc, eq, inArray, notInArray, sql as dsql } from "drizzle-orm";
import { countPendingDocuments } from "@/lib/db/queries/documents";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";

export default async function DashboardLanding() {
  const session = await getDevSession();
  if (!session) redirect("/login");

  const [mats, labor, leadsPage, quotesArr, openPos, pendingGrns, toMatch, approvedUnpaid, pendingDocs, recentEvents] = await Promise.all([
    countMaterials(session.firmId),
    countLabor(session.firmId),
    listLeads({ firmId: session.firmId }),
    listQuotes(session.firmId),
    withFirm(session.firmId, async (tx) => {
      const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
        .from(purchaseOrders)
        .where(inArray(purchaseOrders.status, ["sent", "acknowledged", "partial"]));
      return r?.n ?? 0;
    }),
    withFirm(session.firmId, async (tx) => {
      const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
        .from(purchaseOrders)
        .where(inArray(purchaseOrders.status, ["sent", "acknowledged", "partial"]));
      return r?.n ?? 0;
    }),
    withFirm(session.firmId, async (tx) => {
      const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
        .from(supplierInvoices)
        .where(inArray(supplierInvoices.status, ["received", "matching"]));
      return r?.n ?? 0;
    }),
    withFirm(session.firmId, async (tx) => {
      const included = await tx.selectDistinct({ id: paymentRunItems.supplierInvoiceId }).from(paymentRunItems);
      const idList = included.map((r) => r.id);
      const [r] = idList.length > 0
        ? await tx.select({ n: dsql<number>`count(*)::int` }).from(supplierInvoices)
            .where(and(eq(supplierInvoices.status, "approved"), notInArray(supplierInvoices.id, idList)))
        : await tx.select({ n: dsql<number>`count(*)::int` }).from(supplierInvoices)
            .where(eq(supplierInvoices.status, "approved"));
      return r?.n ?? 0;
    }),
    countPendingDocuments(session.firmId),
    withFirm(session.firmId, async (tx) =>
      tx.select({ id: events.id, name: events.name, subjectType: events.subjectType, createdAt: events.occurredAt })
        .from(events).orderBy(desc(events.occurredAt)).limit(8)),
  ]);

  return (
    <div className="space-y-10">
      <PageHeader
        title={<span>Welcome back, <span className="font-serif italic">{session.name.split(" ")[0]}</span></span>}
        subtitle={session.firmName}
      />

      {/* Pipeline stat cards */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pipeline</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <StatCard label="Leads" value={leadsPage.rows.length} icon={Users} hint="active pipeline" />
          <StatCard label="Quotes" value={quotesArr.length} icon={FileSignature} hint="all versions" />
          <StatCard label="Materials" value={mats} icon={Boxes} hint="in library" />
          <StatCard label="Labor rates" value={labor} icon={Hammer} hint="in catalog" />
        </div>
      </section>

      {/* Procurement stat cards */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Procurement</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <StatCard label="Open POs" value={openPos} icon={ShoppingCart} hint="awaiting delivery" />
          <StatCard label="Pending GRNs" value={pendingGrns} icon={PackageCheck} hint="goods awaiting receipt" />
          <StatCard label="Invoices to match" value={toMatch} icon={ReceiptText} hint="3-way matching" />
          <StatCard label="Approved unpaid" value={approvedUnpaid} icon={CalendarClock} hint="awaiting payment run" />
        </div>
      </section>

      {/* Two-column: activity + pending docs + shortcuts */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <ContentCard className="md:col-span-2">
          <ContentCardHeader title="Recent activity" subtitle="Latest events across workflows" />
          <ContentCardBody>
            {recentEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity yet.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {recentEvents.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0">
                    <div className="min-w-0">
                      <span className="font-medium">{e.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{e.subjectType}</span>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{new Date(e.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </ContentCardBody>
        </ContentCard>

        <ContentCard>
          <ContentCardHeader title="Awaiting you" subtitle="Queue across workflows" />
          <ContentCardBody>
            <ul className="space-y-3 text-sm">
              <QueueRow href="/dashboard/documents" icon={FileText} label="Documents to route" value={pendingDocs} />
              <QueueRow href="/dashboard/procurement/supplier-invoices" icon={ReceiptText} label="Invoices to match" value={toMatch} />
              <QueueRow href="/dashboard/procurement/payment-runs" icon={CalendarClock} label="Approved unpaid" value={approvedUnpaid} />
            </ul>
          </ContentCardBody>
        </ContentCard>
      </section>
    </div>
  );
}

function QueueRow({ href, icon: Icon, label, value }: { href: string; icon: React.ComponentType<{ className?: string }>; label: string; value: number }) {
  return (
    <li>
      <Link href={href as never} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted">
        <span className="flex items-center gap-2.5">
          <Icon className="h-4 w-4 text-muted-foreground" />
          <span>{label}</span>
        </span>
        <span className="font-serif text-lg font-semibold tabular-nums">{value}</span>
      </Link>
    </li>
  );
}
