import { eq, inArray } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { projects, users, type UserRole } from "@/lib/db/schema";
import {
  getOwnerMetricsSections, getAdminMetricsSections, getDesignerMetricsSections,
  type FirmMetricsSection, type PersonalMetricsSection,
} from "./today-view-sections";
import {
  projectVisibilityFilter, isPrivilegedRole,
  listPendingApprovalsForRole, listOverdueTasks, listTasksDueToday,
  listOverdueMilestones, listMilestonesNeedingSignoff, listUpcomingMilestones,
  listUnrespondedComms, listTodaysSiteVisits, listProjectsNeedingDailyLog,
  listMyActiveProjectsWithMetrics, getActiveQuotesSummary, listRecentActivity,
  listRecentUploads,
} from "./today-view-queries";
import {
  loadClientAttention, loadDLPActivity, loadMaintenanceUpsell,
  type ClientAttentionItem, type TouchpointItem, type DLPItem, type VisitItem,
} from "./today-view-client-lifecycle";
import {
  loadDrawingsAndSpecs, type DrawingsAndSpecsSection,
} from "./today-view-draftsperson";

/**
 * Today View — the personalized action inbox served to /dashboard/today.
 * One batched read per user, keyed off role for role-specific sections
 * (e.g. admin sees AR metrics instead of quote margins; owner sees firm
 * signals; designer sees own-owned scope only).
 *
 * All queries use withFirm / RLS; all date SQL casts via ::timestamptz or
 * ::date on ISO strings to avoid postgres.js Date binding quirks.
 */

export type TodayViewUserSummary = { id: string; name: string; role: UserRole };

export type TodayView = {
  user: TodayViewUserSummary;
  generatedAt: string;
  pendingApprovalsToReview: Array<{
    id: string; entityType: string; entityTitle: string;
    requesterName: string | null; requestedAt: string; contextSummary: string;
  }>;
  overdueTasks: Array<{
    id: string; title: string; entityType?: string | null; entityTitle?: string | null;
    dueDate: string; daysOverdue: number; priority: string;
  }>;
  tasksDueToday: Array<{
    id: string; title: string; entityType?: string | null; entityTitle?: string | null; priority: string;
  }>;
  overdueMilestones: Array<{
    id: string; projectName: string; projectId: string; title: string;
    targetDate: string; daysOverdue: number;
  }>;
  milestonesNeedingSignoff: Array<{
    id: string; projectName: string; projectId: string; title: string;
  }>;
  unrespondedClientMessages: Array<{
    id: string; clientName: string; projectName?: string | null;
    receivedAt: string; hoursSince: number; preview: string;
  }>;
  todaysSiteVisits: Array<{
    projectId: string; projectName: string; siteSupervisor: string | null; phase: string;
  }>;
  projectsNeedingDailyLog: Array<{
    projectId: string; projectName: string; lastLogDate?: string | null; currentPhase: string;
  }>;
  myActiveProjects: {
    count: number;
    list: Array<{
      id: string; name: string; currentPhase: string;
      scheduleHealthDays: number | null; budgetUsedPct: number | null;
    }>;
  };
  myActiveQuotes: {
    count: number; pendingApprovalCount: number;
    sentAwaitingResponse: number; expiringSoon: number;
  };
  upcomingMilestonesThisWeek: Array<{
    id: string; projectId: string; projectName: string; title: string; targetDate: string;
  }>;
  recentActivity: Array<{
    type: string; entityType: string | null; entityName: string | null;
    actorName: string | null; occurredAt: string;
  }>;
  recentUploads: {
    count: number;
    items: Array<{ id: string; displayName: string; thumbnailUrl: string | null }>;
  };
  personalMetrics?: PersonalMetricsSection;
  firmMetrics?: FirmMetricsSection;
  clientAttention?: {
    vipsStale: { count: number; items: ClientAttentionItem[] };
    touchpointsThisWeek: { count: number; items: TouchpointItem[] };
    recentDefects: { count: number; bySeverity: Record<string, number> };
  };
  dlpActivity?: {
    dlpsExpiring: { count: number; items: DLPItem[] };
    defectsAwaitingClosure: { count: number };
  };
  maintenanceUpsell?: {
    visitsThisWeek: { count: number; items: VisitItem[] };
    upsellsPastDue: { count: number };
  };
  // Slice multi-role-audit (DR-C1 / DR-H1): draftsperson Today section.
  drawingsAndSpecs?: DrawingsAndSpecsSection;
};

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daysBetween(fromISODate: string, toISODate: string): number {
  const a = new Date(fromISODate + "T00:00:00Z").getTime();
  const b = new Date(toISODate + "T00:00:00Z").getTime();
  return Math.round((b - a) / 86_400_000);
}

export async function getTodayViewForUser(
  firmId: string, userId: string, role: UserRole,
): Promise<TodayView> {
  const today = todayISO();
  const weekEnd = (() => {
    const d = new Date(today + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 7);
    return d.toISOString().slice(0, 10);
  })();

  return withFirm(firmId, async (tx) => {
    const [uRow] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId));
    const userName = uRow?.name ?? "User";

    const visibilityFilter = projectVisibilityFilter(userId, role);

    const visibleProjects = await tx.select({
      id: projects.id, name: projects.name,
      currentPhase: projects.currentPhase,
      status: projects.status,
    }).from(projects).where(visibilityFilter);
    const visibleIds = visibleProjects.map((p) => p.id);
    const nameByProjectId = new Map(visibleProjects.map((p) => [p.id, p.name]));

    const wantsClientAttention = role === "owner" || role === "senior_designer" || role === "designer";
    const wantsDlp = role === "owner" || role === "senior_designer" || role === "admin";
    const wantsMaint = role === "owner" || role === "senior_designer" || role === "admin";
    // Slice multi-role-audit (DR-C1 / DR-H1).
    const wantsDrawingsAndSpecs = role === "draftsperson";

    const [
      pendingApprovalsRaw,
      overdueRaw, todayRaw,
      overdueMilestonesRaw, signoffMilestonesRaw, upcomingMsRaw,
      unrespondedRaw, todaysSiteVisitsRaw, dailyLogNeedRaw,
      activeProjectsMetricsRaw, activeQuotesRaw,
      recentActivityRaw,
      recentUploadsRaw,
      personalMetrics, firmMetrics,
      clientAttention, dlpActivity, maintenanceUpsell,
    ] = await Promise.all([
      listPendingApprovalsForRole(tx, role),
      listOverdueTasks(tx, userId, today),
      listTasksDueToday(tx, userId, today),
      listOverdueMilestones(tx, visibleIds, today),
      listMilestonesNeedingSignoff(tx, visibleIds),
      listUpcomingMilestones(tx, visibleIds, today, weekEnd),
      listUnrespondedComms(tx, role, visibleIds),
      role === "site_supervisor"
        ? listTodaysSiteVisits(tx, userId)
        : Promise.resolve([] as Awaited<ReturnType<typeof listTodaysSiteVisits>>),
      listProjectsNeedingDailyLog(tx, visibleIds, today),
      listMyActiveProjectsWithMetrics(tx, visibleIds),
      getActiveQuotesSummary(tx, userId, role, today),
      listRecentActivity(tx, role, visibleIds),
      listRecentUploads(tx, role, visibleIds),
      role === "admin"
        ? Promise.resolve(null)
        : role === "contractor_external" || role === "site_supervisor" || role === "draftsperson"
          ? Promise.resolve(null)
          : getDesignerMetricsSections(tx, userId),
      role === "owner" || role === "senior_designer"
        ? getOwnerMetricsSections(tx)
        : role === "admin"
          ? getAdminMetricsSections(tx)
          : Promise.resolve(null),
      wantsClientAttention
        ? loadClientAttention(firmId, role === "designer" ? { ownProjectsForUserId: userId } : {})
        : Promise.resolve(null),
      wantsDlp ? loadDLPActivity(firmId) : Promise.resolve(null),
      wantsMaint ? loadMaintenanceUpsell(firmId) : Promise.resolve(null),
    ]);

    // Draftsperson section runs after visibleIds resolved (uses tx scope).
    const drawingsAndSpecs = wantsDrawingsAndSpecs
      ? await loadDrawingsAndSpecs(tx, userId, visibleIds)
      : null;

    // Resolve project names for task entity titles.
    const taskEntityIds = [...overdueRaw, ...todayRaw]
      .filter((t) => t.entityType === "project" && t.entityId)
      .map((t) => t.entityId!) as string[];
    const projectTitleMap = new Map<string, string>();
    if (taskEntityIds.length > 0) {
      const titleRows = await tx.select({ id: projects.id, name: projects.name })
        .from(projects).where(inArray(projects.id, Array.from(new Set(taskEntityIds))));
      for (const r of titleRows) projectTitleMap.set(r.id, r.name);
    }

    const personalMetricsOut = role === "admin" ? undefined : (personalMetrics ?? undefined);

    return {
      user: { id: userId, name: userName, role },
      generatedAt: new Date().toISOString(),
      pendingApprovalsToReview: pendingApprovalsRaw,
      overdueTasks: overdueRaw.map((t) => ({
        id: t.id, title: t.title,
        entityType: t.entityType, entityTitle: projectTitleMap.get(t.entityId ?? "") ?? null,
        dueDate: t.dueDate!, daysOverdue: Math.max(1, -daysBetween(today, t.dueDate!)),
        priority: t.priority,
      })),
      tasksDueToday: todayRaw.map((t) => ({
        id: t.id, title: t.title,
        entityType: t.entityType, entityTitle: projectTitleMap.get(t.entityId ?? "") ?? null,
        priority: t.priority,
      })),
      overdueMilestones: overdueMilestonesRaw.map((m) => ({
        id: m.id, projectName: nameByProjectId.get(m.projectId) ?? "Project",
        projectId: m.projectId, title: m.title,
        targetDate: m.targetDate!, daysOverdue: Math.max(1, -daysBetween(today, m.targetDate!)),
      })),
      milestonesNeedingSignoff: signoffMilestonesRaw.map((m) => ({
        id: m.id, projectName: nameByProjectId.get(m.projectId) ?? "Project",
        projectId: m.projectId, title: m.title,
      })),
      unrespondedClientMessages: unrespondedRaw.map((m) => ({
        id: m.id, clientName: m.clientName ?? "Unknown client",
        projectName: m.projectId ? nameByProjectId.get(m.projectId) ?? null : null,
        receivedAt: m.receivedAt, hoursSince: m.hoursSince,
        preview: m.preview,
      })),
      todaysSiteVisits: todaysSiteVisitsRaw.map((v) => ({
        projectId: v.projectId, projectName: v.projectName,
        siteSupervisor: v.siteSupervisorName, phase: v.currentPhase,
      })),
      projectsNeedingDailyLog: dailyLogNeedRaw.map((p) => ({
        projectId: p.projectId, projectName: p.projectName,
        lastLogDate: p.lastLogDate, currentPhase: p.currentPhase,
      })),
      myActiveProjects: {
        count: activeProjectsMetricsRaw.length,
        list: activeProjectsMetricsRaw.slice(0, 10),
      },
      myActiveQuotes: activeQuotesRaw,
      upcomingMilestonesThisWeek: upcomingMsRaw.map((m) => ({
        id: m.id, projectId: m.projectId,
        projectName: nameByProjectId.get(m.projectId) ?? "Project",
        title: m.title, targetDate: m.targetDate!,
      })),
      recentActivity: recentActivityRaw,
      recentUploads: recentUploadsRaw,
      personalMetrics: personalMetricsOut,
      firmMetrics: firmMetrics ?? undefined,
      clientAttention: clientAttention ?? undefined,
      dlpActivity: dlpActivity ?? undefined,
      maintenanceUpsell: maintenanceUpsell ?? undefined,
      drawingsAndSpecs: drawingsAndSpecs ?? undefined,
    };
  });
}

export { projectVisibilityFilter, isPrivilegedRole };
