import { and, desc, eq, isNull, lt, lte, or, sql as dsql, isNotNull, inArray } from "drizzle-orm";
import {
  invoices, projectMetrics, vendorMetrics, designerMetrics,
  supplierInvoices, paymentRuns, paymentRunItems,
  events, projects, users,
  type UserRole,
} from "@/lib/db/schema";
import { withFirm } from "@/lib/db/client";

function isPrivilegedRoleLocal(r: UserRole): boolean {
  return r === "owner" || r === "senior_designer" || r === "admin";
}

/**
 * Split-off helpers for the Today View. Kept here to keep
 * today-view.ts under the 300-line cap.
 */

type Tx = Parameters<Parameters<typeof withFirm>[1]>[0];

export type PersonalMetricsSection = {
  activeProjects: number;
  quoteWinRate30d: number | null;       // win rate in bps (0–10000)
  avgMarginBps: number | null;
  revenue30dCents: number;
};

export type AdminMetricsSection = {
  activeProjects: number;
  quoteWinRate30d: number | null;
  avgMarginBps: number | null;
  revenue30dCents: number;
};

export type FirmMetricsSection = {
  computedAt: string;
  arOutstandingCents: number;
  arOverdueCents: number;
  overdueProjectsCount: number;
  vendorsNeedingAttention: number;
  pendingPaymentRuns?: number;
  invoicesToMatch?: number;
};

export async function getDesignerMetricsSections(tx: Tx, userId: string): Promise<PersonalMetricsSection> {
  const [m] = await tx.select().from(designerMetrics).where(eq(designerMetrics.userId, userId));
  return {
    activeProjects: m?.activeProjectCount ?? 0,
    quoteWinRate30d: m?.quoteWinRateBps ?? null,
    avgMarginBps: m?.avgQuotedMarginBps ?? null,
    revenue30dCents: Number(m?.revenueAttributableCents ?? 0),
  };
}

export async function getAdminMetricsSections(tx: Tx): Promise<FirmMetricsSection> {
  // Admin sees AR-focused metrics in place of personal metrics.
  const [ar] = await tx.select({
    outstanding: dsql<number>`COALESCE(sum(total_cents), 0)::bigint`,
    overdue: dsql<number>`COALESCE(sum(CASE WHEN due_date < now() THEN total_cents ELSE 0 END), 0)::bigint`,
  }).from(invoices).where(inArray(invoices.status, ["sent"]));

  const [overdueP] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(projectMetrics).where(lt(projectMetrics.scheduleHealthDays, -7));

  const [vendors] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(vendorMetrics).where(and(
      isNotNull(vendorMetrics.reliabilityScoreBps),
      lt(vendorMetrics.reliabilityScoreBps, 5000),
    ));

  const [pendingRuns] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(paymentRuns).where(eq(paymentRuns.status, "draft"));
  const [invToMatch] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(supplierInvoices).where(inArray(supplierInvoices.status, ["received", "matching"]));

  return {
    computedAt: new Date().toISOString(),
    arOutstandingCents: Number(ar?.outstanding ?? 0),
    arOverdueCents: Number(ar?.overdue ?? 0),
    overdueProjectsCount: overdueP?.n ?? 0,
    vendorsNeedingAttention: vendors?.n ?? 0,
    pendingPaymentRuns: pendingRuns?.n ?? 0,
    invoicesToMatch: invToMatch?.n ?? 0,
  };
}

export async function getOwnerMetricsSections(tx: Tx): Promise<FirmMetricsSection> {
  const [ar] = await tx.select({
    outstanding: dsql<number>`COALESCE(sum(total_cents), 0)::bigint`,
    overdue: dsql<number>`COALESCE(sum(CASE WHEN due_date < now() THEN total_cents ELSE 0 END), 0)::bigint`,
  }).from(invoices).where(inArray(invoices.status, ["sent"]));

  const [overdueP] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(projectMetrics).where(lt(projectMetrics.scheduleHealthDays, -7));

  const [vendors] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(vendorMetrics).where(and(
      isNotNull(vendorMetrics.reliabilityScoreBps),
      lt(vendorMetrics.reliabilityScoreBps, 5000),
    ));

  return {
    computedAt: new Date().toISOString(),
    arOutstandingCents: Number(ar?.outstanding ?? 0),
    arOverdueCents: Number(ar?.overdue ?? 0),
    overdueProjectsCount: overdueP?.n ?? 0,
    vendorsNeedingAttention: vendors?.n ?? 0,
  };
}

export async function listRecentActivity(tx: Tx, role: UserRole, visibleIds: string[]) {
  const scope = isPrivilegedRoleLocal(role)
    ? undefined
    : visibleIds.length === 0
      ? dsql`false`
      : or(
          isNull(events.subjectId),
          and(eq(events.subjectType, "project"), inArray(events.subjectId, visibleIds)),
        );
  const rows = await tx.select({
    id: events.id,
    name: events.name,
    subjectType: events.subjectType,
    subjectId: events.subjectId,
    actorUserId: events.actorUserId,
    actorName: users.name,
    occurredAt: events.occurredAt,
  }).from(events)
    .leftJoin(users, eq(users.id, events.actorUserId))
    .where(scope)
    .orderBy(desc(events.occurredAt))
    .limit(20);

  const projIds = rows.filter((r) => r.subjectType === "project" && r.subjectId).map((r) => r.subjectId!) as string[];
  const projMap = new Map<string, string>();
  if (projIds.length > 0) {
    const pr = await tx.select({ id: projects.id, name: projects.name })
      .from(projects).where(inArray(projects.id, Array.from(new Set(projIds))));
    for (const r of pr) projMap.set(r.id, r.name);
  }
  return rows.map((r) => ({
    type: r.name,
    entityType: r.subjectType,
    entityName: r.subjectType === "project" && r.subjectId ? projMap.get(r.subjectId) ?? null : null,
    actorName: r.actorName,
    occurredAt: r.occurredAt.toISOString(),
  }));
}

// silence unused imports
void lte; void paymentRunItems;
