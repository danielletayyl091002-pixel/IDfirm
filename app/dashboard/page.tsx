import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { countMaterials } from "@/lib/db/queries/materials";
import { countLabor } from "@/lib/db/queries/labor";
import { listLeads } from "@/lib/db/queries/leads";
import { listQuotes } from "@/lib/db/queries/quotes";
import { withFirm } from "@/lib/db/client";
import { purchaseOrders, supplierInvoices, paymentRunItems } from "@/lib/db/schema";
import { and, eq, inArray, isNull, notInArray, sql as dsql } from "drizzle-orm";
import { countPendingDocuments } from "@/lib/db/queries/documents";

export default async function DashboardLanding() {
  const session = await getDevSession();
  if (!session) redirect("/login");

  const [mats, labor, leadsPage, quotes, openPos, pendingGrns, toMatch, approvedUnpaid, pendingDocs] = await Promise.all([
    countMaterials(session.firmId),
    countLabor(session.firmId),
    listLeads({ firmId: session.firmId }),
    listQuotes(session.firmId),
    // Open POs: sent / acknowledged / partial
    withFirm(session.firmId, async (tx) => {
      const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
        .from(purchaseOrders)
        .where(inArray(purchaseOrders.status, ["sent", "acknowledged", "partial"]));
      return r?.n ?? 0;
    }),
    // Pending GRNs = POs in sent/acknowledged/partial awaiting more receipts
    withFirm(session.firmId, async (tx) => {
      const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
        .from(purchaseOrders)
        .where(inArray(purchaseOrders.status, ["sent", "acknowledged", "partial"]));
      return r?.n ?? 0;
    }),
    // Invoices to match: status='matching' (receipt-arrived but not fully matched)
    withFirm(session.firmId, async (tx) => {
      const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
        .from(supplierInvoices)
        .where(inArray(supplierInvoices.status, ["received", "matching"]));
      return r?.n ?? 0;
    }),
    // Approved AND not in any payment-run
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
  ]);
  void isNull;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Welcome, {session.name}</h1>
        <p className="text-sm text-muted-foreground">{session.firmName}</p>
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Pipeline</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Card title="Materials" count={mats} href="/dashboard/library" />
          <Card title="Labor rates" count={labor} href="/dashboard/library?tab=labor" />
          <Card title="Leads" count={leadsPage.rows.length} href="/dashboard/leads" />
          <Card title="Quotes" count={quotes.length} href="/dashboard/quotes" />
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Procurement</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Card title="Open POs" count={openPos} href="/dashboard/procurement/purchase-orders" />
          <Card title="Pending GRNs" count={pendingGrns} href="/dashboard/procurement/goods-received" />
          <Card title="Invoices to match" count={toMatch} href="/dashboard/procurement/supplier-invoices" />
          <Card title="Approved unpaid" count={approvedUnpaid} href="/dashboard/procurement/payment-runs" />
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Documents</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <Card title="Pending routing" count={pendingDocs} href="/dashboard/documents" />
        </div>
      </section>
    </div>
  );
}

function Card({ title, count, href }: { title: string; count: number; href: string }) {
  return (
    <a href={href} className="block rounded-lg border bg-card p-5 shadow-sm hover:border-foreground/20">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="mt-2 text-3xl font-semibold">{count}</div>
    </a>
  );
}
