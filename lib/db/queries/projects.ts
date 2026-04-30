import { and, asc, desc, eq, ilike, inArray, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  projects, projectMilestones, projectPhaseTransitions,
  clients, events, users, permits,
} from "@/lib/db/schema";
import {
  type ProjectPhase, canTransitionTo, defaultMilestonesForPhase,
} from "@/lib/project-execution/phases";
import { PERMIT_BLOCKING_STATUSES } from "@/lib/permits/transitions";
import { encodeCursor, decodeCursor, PAGE_SIZE, type Cursor } from "@/lib/validation/pagination";

export type ProjectSort =
  | "created_at:desc" | "created_at:asc"
  | "target_completion_date:asc" | "target_completion_date:desc"
  | "name:asc" | "name:desc";

export type ProjectFilters = {
  status?: "active" | "on_hold" | "completed" | "cancelled";
  phase?: ProjectPhase;
  ownerUserId?: string;
};

export type ProjectListParams = {
  firmId: string;
  search?: string;
  filters?: ProjectFilters;
  sort?: ProjectSort;
  cursor?: string | null;
  /**
   * If provided, applies role-based row filtering AT THE QUERY LEVEL.
   * Privileged roles (owner / senior_designer / admin) see all; other
   * roles see only what they have access to:
   *   • designer: owner_user_id=userId OR userId = ANY(assigned_designer_user_ids)
   *   • site_supervisor: site_supervisor_user_id = userId
   *   • draftsperson: owner_user_id=userId OR userId = ANY(assigned_designer_user_ids) OR userId = ANY(project_access_list)
   *   • contractor_external: userId = ANY(project_access_list)
   *                          OR join against contractor_project_access
   */
  viewer?: { id: string; role: string };
};

export type ProjectListRow = {
  id: string;
  name: string;
  propertyAddress: string | null;
  clientId: string;
  clientName: string;
  status: "active" | "on_hold" | "completed" | "cancelled";
  currentPhase: ProjectPhase;
  startDate: string | null;
  targetCompletionDate: string | null;
  actualCompletionDate: string | null;
  budgetTotalCents: number;
  ownerUserId: string | null;
  ownerName: string | null;
  createdAt: string;
};

export async function listProjects(p: ProjectListParams): Promise<{ rows: ProjectListRow[]; nextCursor: string | null }> {
  return withFirm(p.firmId, async (tx) => {
    const sort: ProjectSort = p.sort ?? "created_at:desc";
    const isDefaultSort = sort === "created_at:desc";
    const cursor = decodeCursor(p.cursor ?? null);

    // Role-based visibility filter. Privileged roles see all; others see
    // only projects they own / are assigned to / have explicit access.
    const viewerFilter = (() => {
      const v = p.viewer;
      if (!v) return undefined;
      if (v.role === "owner" || v.role === "senior_designer" || v.role === "admin") return undefined;
      if (v.role === "site_supervisor") return eq(projects.siteSupervisorUserId, v.id);
      if (v.role === "contractor_external") {
        return dsql`${v.id}::uuid = ANY(${projects.projectAccessList})`;
      }
      // designer / draftsperson: owner OR in assigned_designer_user_ids OR in project_access_list
      return or(
        eq(projects.ownerUserId, v.id),
        dsql`${v.id}::uuid = ANY(${projects.assignedDesignerUserIds})`,
        dsql`${v.id}::uuid = ANY(${projects.projectAccessList})`,
      );
    })();

    const filters = [
      p.filters?.status ? eq(projects.status, p.filters.status) : undefined,
      p.filters?.phase  ? eq(projects.currentPhase, p.filters.phase) : undefined,
      p.filters?.ownerUserId ? eq(projects.ownerUserId, p.filters.ownerUserId) : undefined,
      viewerFilter,
      p.search
        ? or(
            ilike(projects.name, `%${p.search}%`),
            ilike(projects.propertyAddress, `%${p.search}%`),
            ilike(clients.name, `%${p.search}%`),
          )
        : undefined,
      isDefaultSort && cursor
        ? dsql`(${projects.createdAt}, ${projects.id}) < (${new Date(cursor.createdAt)}, ${cursor.id})`
        : undefined,
    ].filter(Boolean);

    const orderBy = (() => {
      switch (sort) {
        case "created_at:asc":               return [asc(projects.createdAt),            asc(projects.id)];
        case "target_completion_date:asc":   return [asc(projects.targetCompletionDate), asc(projects.id)];
        case "target_completion_date:desc":  return [desc(projects.targetCompletionDate),desc(projects.id)];
        case "name:asc":                     return [asc(projects.name),                 asc(projects.id)];
        case "name:desc":                    return [desc(projects.name),                desc(projects.id)];
        case "created_at:desc":
        default:                             return [desc(projects.createdAt),           desc(projects.id)];
      }
    })();

    const rawRows = await tx
      .select({
        id: projects.id,
        name: projects.name,
        propertyAddress: projects.propertyAddress,
        clientId: projects.clientId,
        clientName: clients.name,
        status: projects.status,
        currentPhase: projects.currentPhase,
        startDate: projects.startDate,
        targetCompletionDate: projects.targetCompletionDate,
        actualCompletionDate: projects.actualCompletionDate,
        budgetTotalCents: projects.budgetTotalCents,
        ownerUserId: projects.ownerUserId,
        ownerName: users.name,
        createdAt: projects.createdAt,
      })
      .from(projects)
      .innerJoin(clients, eq(clients.id, projects.clientId))
      .leftJoin(users, eq(users.id, projects.ownerUserId))
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(...orderBy)
      .limit(PAGE_SIZE + 1);

    const page = rawRows.slice(0, PAGE_SIZE);
    const nextCursorObj: Cursor | null = isDefaultSort && rawRows.length > PAGE_SIZE
      ? { createdAt: page[page.length - 1]!.createdAt.toISOString(), id: page[page.length - 1]!.id }
      : null;

    return {
      rows: page.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })) as ProjectListRow[],
      nextCursor: nextCursorObj ? encodeCursor(nextCursorObj) : null,
    };
  });
}

/**
 * Group-by-phase counts for the phase-grouped board view.
 */
export async function countProjectsByPhase(firmId: string): Promise<Record<ProjectPhase, number>> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      phase: projects.currentPhase,
      n: dsql<number>`count(*)::int`,
    }).from(projects).groupBy(projects.currentPhase);
    const out = {} as Record<ProjectPhase, number>;
    for (const r of rows) out[r.phase as ProjectPhase] = r.n;
    return out;
  });
}

// Detail-view fetch with all first-level relations lives in project-detail.ts
// to keep this file under the 300-line cap.
export { getProjectWithRelations } from "./project-detail";

/**
 * Atomically: validate transition → insert transition row → update
 * current_phase on projects → emit event → auto-insert default milestones
 * for the new phase if none exist yet.
 */
export async function transitionPhase(
  firmId: string,
  projectId: string,
  toPhase: ProjectPhase,
  userId: string,
  notes: string | null,
  override?: { reason: string } | null,
): Promise<{ ok: true } | { ok: false; error: string; blockingPermits?: Array<{ id: string; permitType: string; status: string }> }> {
  return withFirm(firmId, async (tx) => {
    const [current] = await tx.select({
      id: projects.id, currentPhase: projects.currentPhase,
    }).from(projects).where(eq(projects.id, projectId));
    if (!current) return { ok: false as const, error: "project_not_found" };

    // Look up any permits in blocking status for the gate check.
    const blocking = await tx.select({
      id: permits.id, permitType: permits.permitType, status: permits.status,
    }).from(permits).where(and(
      eq(permits.projectId, projectId),
      inArray(permits.status, PERMIT_BLOCKING_STATUSES),
    ));

    const gate = canTransitionTo(current.currentPhase as ProjectPhase, toPhase, {
      blockingPermits: blocking.map((b) => ({ id: b.id, permitType: b.permitType, status: b.status })),
      override: override ?? undefined,
    });
    if (!gate.ok) {
      return { ok: false as const, error: gate.reason, blockingPermits: gate.blockingPermits };
    }

    await tx.insert(projectPhaseTransitions).values({
      firmId, projectId,
      fromPhase: current.currentPhase,
      toPhase,
      transitionedByUserId: userId,
      notes,
    });

    await tx.update(projects).set({
      currentPhase: toPhase,
      updatedAt: new Date(),
      ...(toPhase === "handover" && !(await hasActualCompletion(tx, projectId))
        ? { actualCompletionDate: new Date().toISOString().slice(0, 10) }
        : {}),
    }).where(eq(projects.id, projectId));

    await tx.insert(events).values({
      firmId,
      name: "project.phase_transitioned",
      subjectType: "project",
      subjectId: projectId,
      actorUserId: userId,
      payload: { from: current.currentPhase, to: toPhase, notes },
    });

    // Slice 3H-A.2: when entering handover, fire-and-forget DLP +
    // touchpoint generation. Failures must NOT fail the transition.
    if (toPhase === "handover") {
      const handoverAt = new Date();
      // Lazy-imported so projects.ts stays a leaf in the dependency graph.
      void Promise.resolve().then(async () => {
        try {
          const { createDLPForProject } = await import("@/lib/clients/dlp");
          await createDLPForProject(firmId, projectId, handoverAt);
        } catch (e) {
          console.error("dlp gen failed", e);
        }
        try {
          const { generateTouchpointsForProject } = await import("@/lib/clients/touchpoints");
          await generateTouchpointsForProject(firmId, projectId, handoverAt);
        } catch (e) {
          console.error("touchpoint gen failed", e);
        }
      }).catch((e) => console.error("dlp/touchpoint gen failed", e));
    }

    // Auto-seed default milestones for the new phase if none exist.
    const [existing] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(projectMilestones)
      .where(and(eq(projectMilestones.projectId, projectId), eq(projectMilestones.phase, toPhase)));
    if ((existing?.n ?? 0) === 0) {
      const templates = defaultMilestonesForPhase(toPhase);
      if (templates.length > 0) {
        await tx.insert(projectMilestones).values(templates.map((t) => ({
          firmId, projectId, phase: toPhase,
          milestoneType: t.milestoneType,
          title: t.title,
          requiresClientSignoff: t.requiresClientSignoff,
          sortOrder: t.sortOrder,
        })));
      }
    }

    return { ok: true as const };
  });
}

async function hasActualCompletion(tx: Parameters<Parameters<typeof withFirm>[1]>[0], projectId: string): Promise<boolean> {
  const [r] = await tx.select({ d: projects.actualCompletionDate }).from(projects).where(eq(projects.id, projectId));
  return Boolean(r?.d);
}

// Milestone CRUD is split out into lib/db/queries/project-milestones.ts to
// keep this file under the 300-line cap. Re-export so callers that imported
// from "@/lib/db/queries/projects" keep working without touching each call site.
export { upsertMilestone, completeMilestone, recordMilestoneSignoff, deleteMilestone } from "./project-milestones";
export type { MilestoneUpsert } from "./project-milestones";

// ─── Project creation ─────────────────────────────────────────────────────

export async function createProject(firmId: string, input: {
  name: string;
  clientId: string;
  propertyAddress?: string | null;
  leadId?: string | null;
  ownerUserId?: string | null;
  startDate?: string | null;
  targetCompletionDate?: string | null;
  budgetTotalCents?: number;
}): Promise<{ id: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(projects).values({
      firmId,
      name: input.name,
      clientId: input.clientId,
      propertyAddress: input.propertyAddress ?? null,
      leadId: input.leadId ?? null,
      ownerUserId: input.ownerUserId ?? null,
      startDate: input.startDate ?? null,
      targetCompletionDate: input.targetCompletionDate ?? null,
      budgetTotalCents: input.budgetTotalCents ?? 0,
    }).returning({ id: projects.id });

    // Seed briefing milestones.
    const templates = defaultMilestonesForPhase("briefing");
    await tx.insert(projectMilestones).values(templates.map((t) => ({
      firmId, projectId: row!.id, phase: "briefing" as const,
      milestoneType: t.milestoneType,
      title: t.title,
      requiresClientSignoff: t.requiresClientSignoff,
      sortOrder: t.sortOrder,
    })));

    await tx.insert(events).values({
      firmId, name: "project.created",
      subjectType: "project", subjectId: row!.id,
      payload: { name: input.name, leadId: input.leadId ?? null },
    });

    return { id: row!.id };
  });
}

export async function bulkSetProjectStatus(
  firmId: string,
  ids: string[],
  status: "active" | "on_hold" | "completed" | "cancelled",
  reason: string | null,
  userId: string,
): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const res = await tx.update(projects).set({
      status,
      statusOverrideReason: reason,
      updatedAt: new Date(),
    }).where(inArray(projects.id, ids)).returning({ id: projects.id });
    if (res.length > 0) {
      await tx.insert(events).values(res.map((r) => ({
        firmId, name: "project.status_changed",
        subjectType: "project" as const, subjectId: r.id, actorUserId: userId,
        payload: { to: status, reason, bulk: true },
      })));
    }
    return res.length;
  });
}

// Basic picker queries (accepted-quotes, users, clients) live in project-pickers.ts.
export {
  listAcceptedQuotesWithoutProject,
  listFirmUsersBasic,
  listClientsBasic,
} from "./project-pickers";
