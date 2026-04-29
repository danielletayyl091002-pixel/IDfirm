import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql as dsql, not } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  approvals, tasks, projects, projectMilestones, commsMessages, projectDailyLogs,
  events, projectMetrics, quotes, users, clients, contractorProjectAccess,
  documents,
  type UserRole,
} from "@/lib/db/schema";

/**
 * Low-level sub-queries for the Today View. Split from today-view.ts to
 * keep each file under the 300-line cap. All functions take a tx handle
 * from withFirm() — caller is responsible for the enclosing transaction.
 */

export type Tx = Parameters<Parameters<typeof withFirm>[1]>[0];

export function isPrivilegedRole(r: UserRole): boolean {
  return r === "owner" || r === "senior_designer" || r === "admin";
}

export function projectVisibilityFilter(userId: string, role: UserRole) {
  if (isPrivilegedRole(role)) return undefined;
  if (role === "site_supervisor") return eq(projects.siteSupervisorUserId, userId);
  if (role === "contractor_external") {
    return or(
      dsql`${userId}::uuid = ANY(${projects.projectAccessList})`,
      dsql`EXISTS (SELECT 1 FROM ${contractorProjectAccess} cpa
         WHERE cpa.firm_id = ${projects.firmId}
           AND cpa.project_id = ${projects.id}
           AND cpa.contractor_user_id = ${userId}::uuid
           AND cpa.revoked_at IS NULL)`,
    );
  }
  return or(
    eq(projects.ownerUserId, userId),
    dsql`${userId}::uuid = ANY(${projects.assignedDesignerUserIds})`,
    dsql`${userId}::uuid = ANY(${projects.projectAccessList})`,
  );
}

export async function listPendingApprovalsForRole(tx: Tx, role: UserRole) {
  if (role === "designer" || role === "draftsperson" || role === "site_supervisor" || role === "contractor_external") {
    return [];
  }
  const entityFilter = role === "admin" ? eq(approvals.entityType, "payment_run") : undefined;
  const rows = await tx.select({
    id: approvals.id,
    entityType: approvals.entityType,
    entityId: approvals.entityId,
    requestedByUserId: approvals.requestedByUserId,
    requesterName: users.name,
    requestedAt: approvals.requestedAt,
    approvalContext: approvals.approvalContext,
  }).from(approvals)
    .leftJoin(users, eq(users.id, approvals.requestedByUserId))
    .where(and(eq(approvals.status, "pending"), entityFilter))
    .orderBy(desc(approvals.requestedAt))
    .limit(50);

  return rows.map((r) => {
    const ctx = (r.approvalContext ?? {}) as Record<string, unknown>;
    const total = typeof ctx.totalCents === "number" ? ctx.totalCents : null;
    const margin = typeof ctx.marginPctBps === "number" ? ctx.marginPctBps : null;
    const parts: string[] = [];
    if (total != null) parts.push(`$${(total / 100).toFixed(0)}`);
    if (margin != null) parts.push(`${(margin / 100).toFixed(1)}% margin`);
    return {
      id: r.id,
      entityType: r.entityType,
      entityTitle: `${r.entityType.replace(/_/g, " ")} ${r.entityId.slice(0, 8)}`,
      requesterName: r.requesterName,
      requestedAt: r.requestedAt.toISOString(),
      contextSummary: parts.join(" · ") || "—",
    };
  });
}

export async function listOverdueTasks(tx: Tx, userId: string, today: string) {
  return tx.select({
    id: tasks.id, title: tasks.title,
    entityType: tasks.entityType, entityId: tasks.entityId,
    dueDate: tasks.dueDate, priority: tasks.priority,
  }).from(tasks).where(and(
    eq(tasks.assigneeUserId, userId),
    inArray(tasks.status, ["pending", "in_progress"]),
    isNotNull(tasks.dueDate),
    lt(tasks.dueDate, today),
  )).orderBy(asc(tasks.dueDate)).limit(50);
}

export async function listTasksDueToday(tx: Tx, userId: string, today: string) {
  return tx.select({
    id: tasks.id, title: tasks.title,
    entityType: tasks.entityType, entityId: tasks.entityId,
    priority: tasks.priority,
  }).from(tasks).where(and(
    eq(tasks.assigneeUserId, userId),
    inArray(tasks.status, ["pending", "in_progress"]),
    eq(tasks.dueDate, today),
  )).orderBy(desc(tasks.priority)).limit(50);
}

export async function listOverdueMilestones(tx: Tx, visibleIds: string[], today: string) {
  if (visibleIds.length === 0) return [];
  return tx.select({
    id: projectMilestones.id,
    projectId: projectMilestones.projectId,
    title: projectMilestones.title,
    targetDate: projectMilestones.targetDate,
  }).from(projectMilestones).where(and(
    inArray(projectMilestones.projectId, visibleIds),
    not(inArray(projectMilestones.status, ["completed", "skipped"])),
    isNotNull(projectMilestones.targetDate),
    lt(projectMilestones.targetDate, today),
  )).orderBy(asc(projectMilestones.targetDate)).limit(30);
}

export async function listMilestonesNeedingSignoff(tx: Tx, visibleIds: string[]) {
  if (visibleIds.length === 0) return [];
  return tx.select({
    id: projectMilestones.id,
    projectId: projectMilestones.projectId,
    title: projectMilestones.title,
  }).from(projectMilestones).where(and(
    inArray(projectMilestones.projectId, visibleIds),
    eq(projectMilestones.requiresClientSignoff, true),
    isNull(projectMilestones.signedOffAt),
    not(inArray(projectMilestones.status, ["skipped"])),
  )).orderBy(asc(projectMilestones.targetDate)).limit(30);
}

export async function listUpcomingMilestones(tx: Tx, visibleIds: string[], today: string, weekEnd: string) {
  if (visibleIds.length === 0) return [];
  return tx.select({
    id: projectMilestones.id,
    projectId: projectMilestones.projectId,
    title: projectMilestones.title,
    targetDate: projectMilestones.targetDate,
  }).from(projectMilestones).where(and(
    inArray(projectMilestones.projectId, visibleIds),
    not(inArray(projectMilestones.status, ["completed", "skipped"])),
    isNotNull(projectMilestones.targetDate),
    gte(projectMilestones.targetDate, today),
    lte(projectMilestones.targetDate, weekEnd),
  )).orderBy(asc(projectMilestones.targetDate)).limit(20);
}

export async function listUnrespondedComms(tx: Tx, role: UserRole, visibleIds: string[]) {
  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const scopeFilter = isPrivilegedRole(role)
    ? undefined
    : visibleIds.length === 0
      ? dsql`false`
      : inArray(commsMessages.projectId, visibleIds);
  const rows = await tx.select({
    id: commsMessages.id,
    clientId: commsMessages.clientId,
    projectId: commsMessages.projectId,
    receivedAt: commsMessages.createdAt,
    body: commsMessages.body,
    clientName: clients.name,
  }).from(commsMessages)
    .leftJoin(clients, eq(clients.id, commsMessages.clientId))
    .where(and(
      eq(commsMessages.direction, "inbound"),
      lt(commsMessages.createdAt, dsql`${cutoffIso}::timestamptz`),
      scopeFilter,
      dsql`NOT EXISTS (
        SELECT 1 FROM ${commsMessages} c2
        WHERE c2.firm_id = ${commsMessages.firmId}
          AND c2.client_id = ${commsMessages.clientId}
          AND COALESCE(c2.project_id, '00000000-0000-0000-0000-000000000000'::uuid)
              = COALESCE(${commsMessages.projectId}, '00000000-0000-0000-0000-000000000000'::uuid)
          AND c2.direction = 'outbound'
          AND c2.created_at > ${commsMessages.createdAt}
      )`,
    )).orderBy(asc(commsMessages.createdAt)).limit(30);
  const now = Date.now();
  return rows.map((r) => ({
    id: r.id,
    clientId: r.clientId,
    projectId: r.projectId,
    receivedAt: r.receivedAt.toISOString(),
    hoursSince: Math.round((now - r.receivedAt.getTime()) / 3_600_000),
    preview: (r.body ?? "").slice(0, 140),
    clientName: r.clientName,
  }));
}

export async function listTodaysSiteVisits(tx: Tx, userId: string) {
  return tx.select({
    projectId: projects.id,
    projectName: projects.name,
    currentPhase: projects.currentPhase,
    siteSupervisorUserId: projects.siteSupervisorUserId,
    siteSupervisorName: users.name,
  }).from(projects)
    .leftJoin(users, eq(users.id, projects.siteSupervisorUserId))
    .where(and(
      eq(projects.siteSupervisorUserId, userId),
      eq(projects.status, "active"),
    )).limit(20);
}

export const EXECUTION_PHASES = [
  "demolition", "carpentry", "tiling_flooring", "plumbing", "electrical",
  "painting", "finishing", "installation",
] as const;

export async function listProjectsNeedingDailyLog(tx: Tx, visibleIds: string[], today: string) {
  if (visibleIds.length === 0) return [];
  const rows = await tx.select({
    projectId: projects.id,
    projectName: projects.name,
    currentPhase: projects.currentPhase,
    lastLogDate: dsql<string | null>`(
      SELECT max(log_date)::text FROM ${projectDailyLogs} dl
      WHERE dl.firm_id = ${projects.firmId} AND dl.project_id = ${projects.id}
    )`.as("last_log_date"),
    todayLogExists: dsql<boolean>`EXISTS (
      SELECT 1 FROM ${projectDailyLogs} dl
      WHERE dl.firm_id = ${projects.firmId} AND dl.project_id = ${projects.id}
        AND dl.log_date = ${today}::date
    )`.as("today_log_exists"),
  }).from(projects).where(and(
    inArray(projects.id, visibleIds),
    eq(projects.status, "active"),
    inArray(projects.currentPhase, [...EXECUTION_PHASES]),
  )).limit(30);
  return rows.filter((r) => !r.todayLogExists);
}

export async function listMyActiveProjectsWithMetrics(tx: Tx, visibleIds: string[]) {
  if (visibleIds.length === 0) return [];
  const rows = await tx.select({
    id: projects.id,
    name: projects.name,
    currentPhase: projects.currentPhase,
    scheduleHealthDays: projectMetrics.scheduleHealthDays,
    budgetUsedPctBps: projectMetrics.budgetUsedPctBps,
  }).from(projects)
    .leftJoin(projectMetrics, and(
      eq(projectMetrics.projectId, projects.id),
      eq(projectMetrics.firmId, projects.firmId),
    ))
    .where(and(
      inArray(projects.id, visibleIds),
      eq(projects.status, "active"),
    ))
    .orderBy(asc(projects.name))
    .limit(25);
  return rows.map((r) => ({
    id: r.id, name: r.name, currentPhase: r.currentPhase,
    scheduleHealthDays: r.scheduleHealthDays ?? null,
    budgetUsedPct: r.budgetUsedPctBps != null ? Math.round(r.budgetUsedPctBps / 100) : null,
  }));
}

export async function getActiveQuotesSummary(tx: Tx, userId: string, role: UserRole, today: string) {
  const privileged = isPrivilegedRole(role);
  const ownFilter = privileged ? undefined : eq(quotes.createdByUserId, userId);
  const [active] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(quotes).where(and(ownFilter, inArray(quotes.status, ["draft", "pending_approval", "approved", "sent", "viewed"])));
  const [pendingAppr] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(quotes).where(and(ownFilter, eq(quotes.status, "pending_approval")));
  const [sentWaiting] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(quotes).where(and(ownFilter, inArray(quotes.status, ["sent", "viewed"])));
  const threeDays = new Date(today + "T00:00:00Z");
  threeDays.setUTCDate(threeDays.getUTCDate() + 3);
  const [expiring] = await tx.select({ n: dsql<number>`count(*)::int` })
    .from(quotes).where(and(
      ownFilter,
      isNotNull(quotes.portalTokenExpiresAt),
      lte(quotes.portalTokenExpiresAt, threeDays),
      gte(quotes.portalTokenExpiresAt, new Date()),
    ));
  return {
    count: active?.n ?? 0,
    pendingApprovalCount: pendingAppr?.n ?? 0,
    sentAwaitingResponse: sentWaiting?.n ?? 0,
    expiringSoon: expiring?.n ?? 0,
  };
}

// listRecentActivity lives in today-view-sections.ts (line-cap split)
export { listRecentActivity } from "./today-view-sections";

/**
 * Slice 3F-B — Today view "Recent uploads" section. Last-24h documents
 * scoped to the viewer's accessible projects. Privileged roles see firm-wide.
 */
export async function listRecentUploads(
  tx: Tx, role: UserRole, visibleIds: string[],
): Promise<{ count: number; items: { id: string; displayName: string; thumbnailUrl: string | null }[] }> {
  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const privileged = isPrivilegedRole(role);
  const scopeFilter = privileged
    ? undefined
    : visibleIds.length === 0
      ? dsql`false`
      : inArray(documents.associatedProjectId, visibleIds);
  const rows = await tx.select({
    id: documents.id,
    displayName: documents.displayName,
    originalFilename: documents.originalFilename,
    thumbnailUrl: documents.thumbnailUrl,
    receivedAt: documents.receivedAt,
  }).from(documents).where(and(
    isNull(documents.deletedAt),
    gte(documents.receivedAt, dsql`${cutoffIso}::timestamptz`),
    scopeFilter,
  )).orderBy(desc(documents.receivedAt)).limit(20);
  return {
    count: rows.length,
    items: rows.slice(0, 3).map((r) => ({
      id: r.id,
      displayName: r.displayName ?? r.originalFilename ?? "Untitled",
      thumbnailUrl: r.thumbnailUrl,
    })),
  };
}
