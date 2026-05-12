import { redirect } from "next/navigation";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { getTodayViewForUser } from "@/lib/db/queries/today-view";
import { RefreshButton } from "./_sections/refresh-button";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { ApprovalsSection } from "./_sections/approvals-section";
import { TasksSection } from "./_sections/tasks-section";
import { MilestonesSection } from "./_sections/milestones-section";
import { CommsSection } from "./_sections/comms-section";
import { ScheduleSection } from "./_sections/schedule-section";
import { RecentUploadsSection } from "./_sections/recent-uploads";
import { MyWorkSection } from "./_sections/my-work-section";
import { FirmSignalsSection } from "./_sections/firm-signals-section";
import { ActivitySection } from "./_sections/activity-section";
import { PermitsSection } from "./_sections/permits-section";
import { SubcontractorAttentionSection, type SubcontractorAttentionData } from "./_sections/subcontractor-attention";
import { DisputesAttentionSection, type DisputesAttentionData } from "./_sections/disputes-attention";
import { WorkPermitsAttentionSection, type WorkPermitsAttentionData } from "./_sections/work-permits-attention";
import { SafetyAttentionSection, type SafetyAttentionData } from "./_sections/safety-attention";
import { FinancialAlertsSection, loadFinancialAlerts } from "./_sections/financial-alerts";
import { ClientAttentionSection } from "./_sections/client-attention";
import { DLPActivitySection } from "./_sections/dlp-activity";
import { MaintenanceUpsellSection } from "./_sections/maintenance-upsell";
import { DrawingsAndSpecsSection } from "./_sections/drawings-specs";
import { hasPermission } from "@/lib/auth/permissions";
import { getOverduePermits, getPermitsExpiringWithin } from "@/lib/db/queries/permits";
import { getExpiring } from "@/lib/db/queries/subcontractor-compliance";
import { listProjectsRequiringSubs, listDoubleBookingConflicts } from "@/lib/db/queries/subcontractor-assignments";
import {
  listRecentlyRaised, listSlowResponses, listEscalated,
} from "@/lib/db/queries/disputes-attention";
import { listExpiring as listExpiringPermits, listExpired as listExpiredPermits } from "@/lib/db/queries/work-permits";
import {
  listMOMPending, listOpenOlderThan,
} from "@/lib/db/queries/workplace-incidents-attention";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");

  const view = await getTodayViewForUser(s.firmId, s.id, s.role);

  const canViewPermits = hasPermission(s, "PERMIT_VIEW");
  const [overduePermits, expiringPermits] = canViewPermits
    ? await Promise.all([getOverduePermits(s.firmId), getPermitsExpiringWithin(s.firmId, 30)])
    : [[], []];
  const canViewSubs = hasPermission(s, "SUBCONTRACTOR_VIEW");
  const subData: SubcontractorAttentionData = canViewSubs
    ? await Promise.all([
        getExpiring(s.firmId, 30),
        // Designer-scoped: only their projects. Privileged roles see firm-wide.
        listProjectsRequiringSubs(s.firmId,
          s.role === "designer" || s.role === "site_supervisor" ? s.id : undefined),
        listDoubleBookingConflicts(s.firmId),
      ]).then(([expiringCompliance, unassignedProjects, doubleBookings]) =>
        ({ expiringCompliance, unassignedProjects, doubleBookings })
      )
    : { expiringCompliance: [], unassignedProjects: [], doubleBookings: [] };

  const canViewDisputes = hasPermission(s, "DISPUTE_VIEW")
    && (s.role === "owner" || s.role === "senior_designer" || s.role === "admin");
  const disputesData: DisputesAttentionData = canViewDisputes
    ? await Promise.all([
        listRecentlyRaised(s.firmId, 7),
        listSlowResponses(s.firmId, 14),
        listEscalated(s.firmId),
      ]).then(([recentlyRaised, slowResponses, escalated]) =>
        ({ recentlyRaised, slowResponses, escalated })
      )
    : { recentlyRaised: [], slowResponses: [], escalated: [] };

  const canViewWorkPermits = hasPermission(s, "WORK_PERMIT_VIEW");
  const workPermitsData: WorkPermitsAttentionData = canViewWorkPermits
    ? await Promise.all([
        listExpiringPermits(s.firmId, 30),
        listExpiredPermits(s.firmId),
      ]).then(([expiring, expired]) => ({ expiring, expired }))
    : { expiring: [], expired: [] };

  const canViewFinancials = hasPermission(s, "FINANCIALS_OWN_PROJECTS");
  const financialAlerts = canViewFinancials ? await loadFinancialAlerts(s.firmId, s.role) : null;

  const canViewSafety = hasPermission(s, "INCIDENT_REPORT")
    && (s.role === "owner" || s.role === "senior_designer" || s.role === "admin" || s.role === "site_supervisor");
  const safetyData: SafetyAttentionData = canViewSafety
    ? await Promise.all([
        listMOMPending(s.firmId),
        listOpenOlderThan(s.firmId, 7),
      ]).then(([momPending, openOlder]) => ({ momPending, openOlder }))
    : { momPending: [], openOlder: [] };

  const permitsNeedingAttention = (() => {
    const seen = new Set<string>();
    const out: typeof overduePermits = [];
    for (const r of [...overduePermits, ...expiringPermits]) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push(r);
    }
    return out;
  })();

  const firstName = s.name.split(" ")[0] ?? s.name;
  const now = new Date();
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";
  const todayLabel = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const counts = {
    approvals: view.pendingApprovalsToReview.length,
    overdueTasks: view.overdueTasks.length,
    signoff: view.milestonesNeedingSignoff.length,
    unresponded: view.unrespondedClientMessages.length,
  };
  const totalActions = counts.approvals + counts.overdueTasks + counts.signoff + counts.unresponded;
  const isInboxZero = totalActions === 0
    && view.tasksDueToday.length === 0 && view.overdueMilestones.length === 0
    && view.projectsNeedingDailyLog.length === 0;

  return (
    <div className="space-y-6">
      {/* Top bar */}
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">
            {greeting}, <span className="font-serif italic">{firstName}</span>
          </h1>
          <p className="text-sm text-muted-foreground">{s.firmName} · {todayLabel}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground tabular-nums">{todayLabel}</span>
          <RefreshButton />
        </div>
      </header>

      {/* Hero action-count card.
          Slice multi-role-audit (M1): 2-column grid on mobile so the
          'milestones need signoff' label doesn't truncate at 390px. */}
      <div className={`rounded-2xl border p-5 shadow-sm ${totalActions > 0 ? "border-amber-500/40 bg-amber-500/5" : "bg-card"}`}>
        {totalActions > 0 ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:flex sm:flex-wrap sm:items-center sm:gap-x-6 sm:gap-y-2">
            <HeroCount href="#approvals" count={counts.approvals} label="approvals" />
            <HeroCount href="#tasks" count={counts.overdueTasks} label="overdue tasks" />
            <HeroCount href="#milestones" count={counts.signoff} label="milestones need signoff" />
            <HeroCount href="#comms" count={counts.unresponded} label="unresponded messages" />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No action-required items right now.</p>
        )}
      </div>

      {isInboxZero ? (
        <ContentCard>
          <ContentCardBody>
            <EmptyState
              title="Inbox zero."
              description="Nothing overdue, nothing needs signoff. Great momentum."
            />
          </ContentCardBody>
        </ContentCard>
      ) : null}

      <ApprovalsSection rows={view.pendingApprovalsToReview} />
      <TasksSection overdue={view.overdueTasks} today={view.tasksDueToday} />
      <MilestonesSection
        overdue={view.overdueMilestones}
        signoff={view.milestonesNeedingSignoff}
        upcoming={view.upcomingMilestonesThisWeek}
      />
      <CommsSection rows={view.unrespondedClientMessages} />
      <ScheduleSection visits={view.todaysSiteVisits} needLogs={view.projectsNeedingDailyLog} />
      <RecentUploadsSection data={view.recentUploads} />
      <PermitsSection rows={permitsNeedingAttention} />
      {canViewSubs && <SubcontractorAttentionSection data={subData} />}
      {canViewDisputes && <DisputesAttentionSection data={disputesData} />}
      {canViewWorkPermits && <WorkPermitsAttentionSection data={workPermitsData} />}
      {canViewSafety && <SafetyAttentionSection data={safetyData} />}
      {financialAlerts && <FinancialAlertsSection data={financialAlerts} />}
      <MyWorkSection view={view} />
      {view.firmMetrics && (s.role === "owner" || s.role === "senior_designer") && (
        <FirmSignalsSection metrics={view.firmMetrics} />
      )}
      {view.clientAttention && <ClientAttentionSection data={view.clientAttention} />}
      {view.dlpActivity && <DLPActivitySection data={view.dlpActivity} />}
      {view.maintenanceUpsell && <MaintenanceUpsellSection data={view.maintenanceUpsell} />}
      {view.drawingsAndSpecs && <DrawingsAndSpecsSection data={view.drawingsAndSpecs} />}
      <ActivitySection rows={view.recentActivity} />
    </div>
  );
}

function HeroCount({ href, count, label }: { href: string; count: number; label: string }) {
  const isZero = count === 0;
  return (
    <a href={href} className={`inline-flex items-baseline gap-1.5 ${isZero ? "opacity-60" : "hover:underline"}`}>
      <span className={`font-serif text-2xl font-semibold tabular-nums ${isZero ? "" : "text-amber-700 dark:text-amber-400"}`}>{count}</span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </a>
  );
}
