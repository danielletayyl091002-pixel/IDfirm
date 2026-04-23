import { and, eq, sql as dsql } from "drizzle-orm";
import { type Tx } from "@/lib/db/client";
import {
  purchaseOrders, supplierInvoices, invoices, quotes, projects,
  users, events, commsMessages, documents,
  projectMilestones, goodsReceivedNotes, grnLineItems, leads,
} from "@/lib/db/schema";

/**
 * Per-entity metric compute functions. Split from metrics.ts to keep each
 * file under the 300-line cap. Each returns the row shape UPSERTed by
 * refreshVendorMetrics / refreshClientMetrics / etc.
 *
 * Date → text conversion: postgres.js rejects JS Date objects inside
 * `filter (where ts >= ${date})` aggregate clauses with a
 * "Buffer.byteLength(Date)" TypeError. Passing an ISO string cast to
 * `::timestamptz` on the server side avoids the issue entirely.
 */

const asDate = (v: unknown): Date | null =>
  v == null ? null : v instanceof Date ? v : new Date(v as string | number);
const asStr = (v: unknown): string | null =>
  v == null ? null : typeof v === "string" ? v : String(v);

export async function computeVendorMetrics(tx: Tx, vendorId: string) {
  const yearStart = new Date(new Date().getFullYear(), 0, 1).toISOString();

  const [poStats] = await tx.select({
    total: dsql<number>`count(*)::int`,
    active: dsql<number>`count(*) filter (where ${purchaseOrders.status} in ('sent','acknowledged','partial'))::int`,
    totalSpend: dsql<number>`coalesce(sum(${purchaseOrders.totalCents})::bigint, 0)`,
    ytdSpend: dsql<number>`coalesce(sum(${purchaseOrders.totalCents}) filter (where ${purchaseOrders.createdAt} >= ${yearStart}::timestamptz), 0)::bigint`,
    lastOrder: dsql<Date | null>`max(${purchaseOrders.createdAt})`,
  }).from(purchaseOrders).where(eq(purchaseOrders.vendorId, vendorId));

  const [invStats] = await tx.select({
    avgPaymentDays: dsql<string | null>`avg(extract(day from (${supplierInvoices.updatedAt} - ${supplierInvoices.invoiceDate}::timestamptz))) filter (where ${supplierInvoices.status}='paid')::text`,
    lastInvoice: dsql<Date | null>`max(${supplierInvoices.invoiceDate})`,
  }).from(supplierInvoices).where(eq(supplierInvoices.vendorId, vendorId));

  // Delivery on-time + damage rates via GRNs linked to this vendor's POs.
  const deliveryRows = await tx.select({
    expected: purchaseOrders.expectedDeliveryAt, received: goodsReceivedNotes.receivedAt,
  }).from(goodsReceivedNotes)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, goodsReceivedNotes.poId))
    .where(eq(purchaseOrders.vendorId, vendorId));

  let onTimeCount = 0;
  const deliveryDiffs: number[] = [];
  for (const r of deliveryRows) {
    if (r.expected && r.received) {
      const diffDays = (r.received.getTime() - r.expected.getTime()) / 86400_000;
      deliveryDiffs.push(diffDays);
      if (diffDays <= 0) onTimeCount++;
    }
  }
  const onTimeRateBps = deliveryRows.length > 0 ? Math.round((onTimeCount / deliveryRows.length) * 10_000) : null;
  const avgDeliveryDays = deliveryDiffs.length > 0
    ? (deliveryDiffs.reduce((a, b) => a + b, 0) / deliveryDiffs.length).toFixed(2)
    : null;

  const [damageStats] = await tx.select({
    totalLines: dsql<number>`count(*)::int`,
    damagedLines: dsql<number>`count(*) filter (where ${grnLineItems.condition} <> 'ok')::int`,
  }).from(grnLineItems)
    .innerJoin(goodsReceivedNotes, eq(goodsReceivedNotes.id, grnLineItems.grnId))
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, goodsReceivedNotes.poId))
    .where(eq(purchaseOrders.vendorId, vendorId));
  const damageRateBps = (damageStats?.totalLines ?? 0) > 0
    ? Math.round(((damageStats?.damagedLines ?? 0) / damageStats!.totalLines) * 10_000)
    : null;

  // Reliability: 0.5*on_time + 0.3*(10000-damage) + 0.2*payment_reliability.
  const paymentReliabilityBps = invStats?.avgPaymentDays == null ? 10_000
    : Math.max(0, 10_000 - Math.min(10_000, Math.round(Number(invStats.avgPaymentDays) * 100)));
  const reliabilityScoreBps = onTimeRateBps != null && damageRateBps != null
    ? Math.max(0, Math.min(10_000, Math.round(
        0.5 * onTimeRateBps + 0.3 * (10_000 - damageRateBps) + 0.2 * paymentReliabilityBps,
      )))
    : null;

  return {
    totalPoCount: poStats?.total ?? 0,
    activePoCount: poStats?.active ?? 0,
    totalSpendCents: Number(poStats?.totalSpend ?? 0),
    ytdSpendCents: Number(poStats?.ytdSpend ?? 0),
    avgDeliveryDays,
    onTimeRateBps,
    damageRateBps,
    avgInvoicePaymentDays: asStr(invStats?.avgPaymentDays),
    lastOrderAt: asDate(poStats?.lastOrder),
    lastInvoiceAt: asDate(invStats?.lastInvoice),
    reliabilityScoreBps,
    computedAt: new Date(),
  };
}

export async function computeClientMetrics(tx: Tx, clientId: string) {
  const [ltv] = await tx.select({
    total: dsql<number>`coalesce(sum(${invoices.totalCents}) filter (where ${invoices.status}='paid'), 0)::bigint`,
  }).from(invoices).innerJoin(projects, eq(projects.id, invoices.projectId))
    .where(eq(projects.clientId, clientId));

  const [projectCounts] = await tx.select({
    total: dsql<number>`count(*)::int`,
    active: dsql<number>`count(*) filter (where ${projects.status} not in ('completed','cancelled'))::int`,
    inDefect: dsql<number>`count(*) filter (where ${projects.currentPhase}='defect_liability')::int`,
  }).from(projects).where(eq(projects.clientId, clientId));

  const [quoteCount] = await tx.select({
    total: dsql<number>`count(*)::int`,
  }).from(quotes).innerJoin(projects, eq(projects.id, quotes.projectId))
    .where(eq(projects.clientId, clientId));

  const [lastInteraction] = await tx.select({
    latest: dsql<Date | null>`max(${commsMessages.createdAt})`,
  }).from(commsMessages).where(eq(commsMessages.clientId, clientId));

  const latestDate = asDate(lastInteraction?.latest);
  const daysSince = latestDate ? Math.floor((Date.now() - latestDate.getTime()) / 86400_000) : null;

  const sixMonthsAgo = new Date(Date.now() - 180 * 86400_000);
  const [recentCompleted] = await tx.select({
    latest: dsql<string | null>`max(${projects.actualCompletionDate})::text`,
  }).from(projects).where(and(
    eq(projects.clientId, clientId),
    eq(projects.status, "completed"),
  ));
  const upsellCandidate = (projectCounts?.active ?? 0) === 0
    && recentCompleted?.latest != null
    && new Date(recentCompleted.latest) < sixMonthsAgo;

  return {
    lifetimeValueCents: Number(ltv?.total ?? 0),
    activeProjectCount: projectCounts?.active ?? 0,
    totalProjectCount: projectCounts?.total ?? 0,
    totalQuoteCount: quoteCount?.total ?? 0,
    daysSinceLastInteraction: daysSince,
    avgPaymentDaysLate: null,
    upsellCandidate: Boolean(upsellCandidate),
    inDefectPeriodCount: projectCounts?.inDefect ?? 0,
    referralCount: 0,
    computedAt: new Date(),
  };
}

export async function computeProjectMetrics(tx: Tx, projectId: string) {
  const [proj] = await tx.select({
    budget: projects.budgetTotalCents, target: projects.targetCompletionDate,
    currentPhase: projects.currentPhase, status: projects.status,
  }).from(projects).where(eq(projects.id, projectId));
  if (!proj) {
    return { budgetUsedCents: 0, budgetUsedPctBps: null, scheduleHealthDays: null,
      avgPhaseDays: null, openMilestones: 0, overdueMilestones: 0,
      outstandingApprovals: 0, totalDocuments: 0, totalComms: 0, computedAt: new Date() };
  }

  const [spend] = await tx.select({
    total: dsql<number>`coalesce(sum(${supplierInvoices.totalCents}) filter (where ${supplierInvoices.status}='paid'), 0)::bigint`,
  }).from(supplierInvoices)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, supplierInvoices.poId))
    .where(eq(purchaseOrders.projectId, projectId));

  const [mileCounts] = await tx.select({
    open: dsql<number>`count(*) filter (where ${projectMilestones.status} in ('pending','in_progress'))::int`,
    overdue: dsql<number>`count(*) filter (where ${projectMilestones.status} in ('pending','in_progress') and ${projectMilestones.targetDate} is not null and ${projectMilestones.targetDate} < current_date)::int`,
    awaiting: dsql<number>`count(*) filter (where ${projectMilestones.requiresClientSignoff}=true and ${projectMilestones.signedOffAt} is null)::int`,
  }).from(projectMilestones).where(eq(projectMilestones.projectId, projectId));

  const [docCount] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(documents).where(eq(documents.associatedProjectId, projectId));
  const [commCount] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(commsMessages).where(eq(commsMessages.projectId, projectId));

  const budgetUsedPctBps = proj.budget && proj.budget > 0
    ? Math.round((Number(spend?.total ?? 0) / proj.budget) * 10_000) : null;
  const scheduleHealthDays = proj.target
    ? Math.floor((new Date(proj.target).getTime() - Date.now()) / 86400_000) : null;

  return {
    budgetUsedCents: Number(spend?.total ?? 0),
    budgetUsedPctBps,
    scheduleHealthDays,
    avgPhaseDays: null,
    openMilestones: mileCounts?.open ?? 0,
    overdueMilestones: mileCounts?.overdue ?? 0,
    outstandingApprovals: mileCounts?.awaiting ?? 0,
    totalDocuments: docCount?.n ?? 0,
    totalComms: commCount?.n ?? 0,
    computedAt: new Date(),
  };
}

export async function computeDesignerMetrics(tx: Tx, userId: string) {
  const thirtyAgo = new Date(Date.now() - 30 * 86400_000).toISOString();
  const ninetyAgo = new Date(Date.now() - 90 * 86400_000).toISOString();

  const [proj] = await tx.select({
    n: dsql<number>`count(*) filter (where ${projects.status} not in ('completed','cancelled'))::int`,
  }).from(projects).where(eq(projects.ownerUserId, userId));

  const [leadToQuoteAvg] = await tx.select({
    avg: dsql<string | null>`avg(extract(day from (${quotes.createdAt} - ${leads.createdAt})))::text`,
  }).from(quotes)
    .innerJoin(projects, eq(projects.id, quotes.projectId))
    .innerJoin(leads, eq(leads.id, projects.leadId))
    .where(eq(leads.assignedTo, userId));

  const [quotesRecent] = await tx.select({
    n30: dsql<number>`count(*) filter (where ${quotes.createdAt} >= ${thirtyAgo}::timestamptz)::int`,
    acceptedNinety: dsql<number>`count(*) filter (where ${quotes.status}='accepted' and ${quotes.createdAt} >= ${ninetyAgo}::timestamptz)::int`,
    sentNinety: dsql<number>`count(*) filter (where ${quotes.status} in ('sent','accepted','rejected','expired') and ${quotes.createdAt} >= ${ninetyAgo}::timestamptz)::int`,
    avgMargin: dsql<number | null>`avg(${quotes.marginPctBps})::int`,
  }).from(quotes)
    .innerJoin(projects, eq(projects.id, quotes.projectId))
    .where(eq(projects.ownerUserId, userId));

  const winRateBps = (quotesRecent?.sentNinety ?? 0) > 0
    ? Math.round(((quotesRecent?.acceptedNinety ?? 0) / quotesRecent!.sentNinety) * 10_000) : null;

  const [revenueRow] = await tx.select({
    total: dsql<number>`coalesce(sum(${invoices.totalCents}) filter (where ${invoices.status}='paid'), 0)::bigint`,
  }).from(invoices)
    .innerJoin(projects, eq(projects.id, invoices.projectId))
    .where(eq(projects.ownerUserId, userId));

  void users; void events; // silence unused imports if tree-shaken
  return {
    activeProjectCount: proj?.n ?? 0,
    quoteCount30d: quotesRecent?.n30 ?? 0,
    quoteWinRateBps: winRateBps,
    avgQuotedMarginBps: quotesRecent?.avgMargin ?? null,
    avgLeadToQuoteDays: asStr(leadToQuoteAvg?.avg),
    revenueAttributableCents: Number(revenueRow?.total ?? 0),
    computedAt: new Date(),
  };
}
