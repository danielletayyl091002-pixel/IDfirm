import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Sparkles } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { get360ForClient } from "@/lib/db/queries/client-lifecycle";
import { listVisitsForContract } from "@/lib/clients/maintenance";
import { getReferralChain, getReferralCreditsForClient } from "@/lib/clients/referrals";
import { listTagsForEntity, listFirmTags } from "@/lib/db/queries/tags";
import { db } from "@/lib/db/client";
import { clients } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { PageHeader } from "@/components/layout/page-header";
import { EntityTagsDisplay } from "@/components/tags/entity-tags-display";
import { TierPill } from "../_parts/tier-pill";
import { ClientTabBar, type ClientTabKey } from "./_shared";
import { OverviewTab } from "./tabs/overview";
import { ProjectsTab } from "./tabs/projects";
import { CommsTab } from "./tabs/comms";
import { TouchpointsTab } from "./tabs/touchpoints";
import { DLPDefectsTab } from "./tabs/dlp-defects";
import { MaintenanceTab } from "./tabs/maintenance";
import { UpsellTab } from "./tabs/upsell";
import { ReferralsTab } from "./tabs/referrals";
import { NotesTab } from "./tabs/notes";
import { TasksTab } from "./tabs/tasks";
import { ActivityTab } from "./tabs/activity";
import type { ClientTier } from "@/lib/db/schema";

const ALL_TABS: ClientTabKey[] = [
  "overview", "projects", "comms",
  "touchpoints", "dlp-defects", "maintenance", "upsell", "referrals",
  "notes", "tasks", "activity",
];
const TAB_LABELS: Record<ClientTabKey, string> = {
  overview: "Overview", projects: "Projects", comms: "Comms",
  touchpoints: "Touchpoints", "dlp-defects": "DLP & defects",
  maintenance: "Maintenance", upsell: "Upsell", referrals: "Referrals",
  notes: "Notes", tasks: "Tasks", activity: "Activity",
};

export default async function ClientDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const { tab: tabParam } = await searchParams;

  const data = await get360ForClient(s.firmId, id);
  if (!data) notFound();

  const sessionForPerms = await sessionWithRole().catch(() => null);
  const can = (p: Parameters<typeof hasPermission>[1]) =>
    sessionForPerms ? hasPermission(sessionForPerms, p) : false;

  // Pull the lifecycle bundle from the 360 aggregator.
  const { client, metrics: rawMetrics, projects, quotes, contracts, invoices, comms, events, lifecycle } = data;

  // The clients schema row exposes tierOverride; the joined `clientMetrics` view
  // in `getClientWithRelations` does not include it. Fetch client raw row for
  // tier UI (we still get tier from the same row implicit via aggregator below).
  const [clientRow] = await db.select().from(clients).where(and(eq(clients.firmId, s.firmId), eq(clients.id, id)));
  const tier = (clientRow?.tier ?? "prospect") as ClientTier;
  const tierOverride = clientRow?.tierOverride ?? false;
  const responseSlaHours = clientRow?.responseSlaHours ?? 24;
  const lastEngagedAt = clientRow?.lastEngagedAt ?? null;
  const nextTouchpointDueAt = clientRow?.nextTouchpointDueAt ?? null;

  const metrics = rawMetrics
    ? {
        lifetimeValueCents: Number(rawMetrics.lifetimeValueCents ?? 0),
        activeProjectCount: rawMetrics.activeProjectCount ?? 0,
        totalProjectCount: rawMetrics.totalProjectCount ?? 0,
        daysSinceLastInteraction: rawMetrics.daysSinceLastInteraction ?? null,
        inDefectPeriodCount: rawMetrics.inDefectPeriodCount ?? 0,
        upsellCandidate: Boolean(rawMetrics.upsellCandidate),
      }
    : null;

  // Visits for each maintenance contract (loaded only when tab needs them).
  const requested = (ALL_TABS as string[]).includes(tabParam ?? "") ? (tabParam as ClientTabKey) : "overview";
  // Permission gating per tab.
  const tabPerms: Record<ClientTabKey, boolean> = {
    overview: true, projects: true, comms: true,
    touchpoints: can("TOUCHPOINT_VIEW") || can("TOUCHPOINT_MANAGE"),
    "dlp-defects": can("DLP_MANAGE") || can("DEFECT_MANAGE") || can("DEFECT_RAISE"),
    maintenance: can("MAINTENANCE_CONTRACT_MANAGE"),
    upsell: can("UPSELL_VIEW") || can("UPSELL_MANAGE"),
    referrals: can("REFERRAL_VIEW"),
    notes: true, tasks: true, activity: true,
  };
  const activeTab: ClientTabKey = tabPerms[requested] ? requested : "overview";

  let visitsByContract = new Map<string, Awaited<ReturnType<typeof listVisitsForContract>>>();
  if (activeTab === "maintenance") {
    const all = await Promise.all(
      lifecycle.maintenanceContracts.map((c) => listVisitsForContract(s.firmId, c.id).then((v) => [c.id, v] as const)),
    );
    visitsByContract = new Map(all);
  }

  let chain: Awaited<ReturnType<typeof getReferralChain>> = [];
  let credits: Awaited<ReturnType<typeof getReferralCreditsForClient>> = [];
  if (activeTab === "referrals") {
    [chain, credits] = await Promise.all([
      getReferralChain(s.firmId, id),
      getReferralCreditsForClient(s.firmId, id),
    ]);
  }

  const [currentTags, firmTags] = await Promise.all([
    listTagsForEntity(s.firmId, "client", id),
    listFirmTags(s.firmId),
  ]);

  const visibleTabs = ALL_TABS.filter((k) => tabPerms[k]).map((k) => ({ key: k, label: TAB_LABELS[k] }));

  return (
    <div>
      <Link href="/dashboard/clients" className="mb-2 inline-block text-xs text-muted-foreground hover:text-foreground hover:underline">← All clients</Link>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            {client.name}
            <TierPill tier={tier} />
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {client.email && <span>{client.email}</span>}
            {client.phone && <span className="text-muted-foreground">· {client.phone}</span>}
            {client.address && <span className="text-muted-foreground">· {client.address}</span>}
            {metrics?.upsellCandidate && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent/25 px-2 py-0.5 text-[10px] font-medium text-accent-foreground">
                <Sparkles className="h-2.5 w-2.5" />upsell candidate
              </span>
            )}
          </span>
        }
      />

      <div className="mb-4">
        <EntityTagsDisplay entityType="client" entityId={id} currentTags={currentTags} availableTags={firmTags} />
      </div>

      <div className="mb-6">
        <ClientTabBar activeTab={activeTab} visibleTabs={visibleTabs} />
      </div>

      {activeTab === "overview" && (
        <OverviewTab
          client={{ id, name: client.name, tier, tierOverride, responseSlaHours, lastEngagedAt, nextTouchpointDueAt }}
          metrics={metrics}
          projects={projects}
          quotes={quotes}
          contracts={contracts}
          invoices={invoices}
          comms={comms}
          canTierOverride={can("CLIENT_TIER_OVERRIDE")}
        />
      )}
      {activeTab === "projects" && <ProjectsTab projects={projects.map((p) => ({ ...p, createdAt: p.createdAt as unknown as string }))} />}
      {activeTab === "comms" && <CommsTab comms={comms} />}
      {activeTab === "touchpoints" && (
        <TouchpointsTab
          clientId={id}
          touchpoints={lifecycle.touchpoints.map((t) => ({
            id: t.id,
            clientId: t.clientId,
            projectId: t.projectId,
            touchpointType: t.touchpointType as string,
            status: t.status as string,
            dueAt: t.dueAt,
            completedAt: t.completedAt,
            title: t.title,
            notes: t.notes,
            skipReason: t.skipReason,
            linkedCommsId: t.linkedCommsId,
          }))}
          canManage={can("TOUCHPOINT_MANAGE")}
        />
      )}
      {activeTab === "dlp-defects" && (
        <DLPDefectsTab
          dlps={lifecycle.dlps.map((d) => ({
            id: d.id, projectId: d.projectId, status: d.status as string,
            startDate: d.startDate, endDate: d.endDate, durationMonths: d.durationMonths,
            closedAt: d.closedAt, closureSummary: d.closureSummary,
          }))}
          defects={lifecycle.defects.map((d) => ({
            id: d.id, projectId: d.projectId, dlpId: d.dlpId,
            status: d.status as string, severity: d.severity as string,
            title: d.title, description: d.description, location: d.location,
            raisedAt: d.raisedAt, scheduledFixDate: d.scheduledFixDate,
            fixSummary: d.fixSummary,
          }))}
          projects={projects.map((p) => ({ id: p.id, name: p.name }))}
          canCloseDLP={can("DLP_CLOSE")}
          canCloseDefect={can("DEFECT_CLOSE")}
          canUpdateStatus={can("DEFECT_MANAGE")}
        />
      )}
      {activeTab === "maintenance" && (
        <MaintenanceTab
          clientId={id}
          contracts={lifecycle.maintenanceContracts.map((c) => ({
            id: c.id, status: c.status as string,
            serviceType: c.serviceType as string, frequency: c.frequency as string,
            startDate: c.startDate, endDate: c.endDate,
            annualValueCents: Number(c.annualValueCents ?? 0),
            visitValueCents: Number(c.visitValueCents ?? 0),
            notes: c.notes,
          }))}
          visitsByContract={
            new Map(
              Array.from(visitsByContract.entries()).map(([cid, list]) => [
                cid,
                list.map((v) => ({
                  id: v.id, contractId: v.contractId,
                  scheduledDate: v.scheduledDate,
                  visitStatus: v.visitStatus as string,
                  completedAt: v.completedAt,
                  notes: v.notes,
                })),
              ]),
            )
          }
          canManage={can("MAINTENANCE_CONTRACT_MANAGE")}
        />
      )}
      {activeTab === "upsell" && (
        <UpsellTab
          clientId={id}
          upsells={lifecycle.upsells.map((u) => ({
            id: u.id, clientId: u.clientId, status: u.status as string,
            source: u.source, title: u.title, description: u.description,
            estimatedValueCents: u.estimatedValueCents != null ? Number(u.estimatedValueCents) : null,
            finalRevenueCents: u.finalRevenueCents != null ? Number(u.finalRevenueCents) : null,
            identifiedAt: u.identifiedAt as Date,
          }))}
          canManage={can("UPSELL_MANAGE")}
        />
      )}
      {activeTab === "referrals" && (
        <ReferralsTab
          chain={chain}
          referredClients={lifecycle.referredClients.map((c) => ({ id: c.id, name: c.name, tier: c.tier as string }))}
          credits={credits.map((c) => ({
            introducingClientId: c.introducingClientId,
            referredClientId: c.referredClientId,
            referredProjectCount: c.referredProjectCount,
            referredLifetimeValueCents: Number(c.referredLifetimeValueCents ?? 0),
          }))}
        />
      )}
      {activeTab === "notes" && <NotesTab firmId={s.firmId} clientId={id} currentUserId={s.userId} />}
      {activeTab === "tasks" && <TasksTab firmId={s.firmId} clientId={id} />}
      {activeTab === "activity" && <ActivityTab events={events} />}
    </div>
  );
}
