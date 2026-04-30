/**
 * Client touchpoints — generation and lifecycle.
 * Atomic via withFirm + event-sourced.
 */
import { and, asc, eq, gte, lte, sql as dsql } from "drizzle-orm";
import { withFirm, type Tx } from "@/lib/db/client";
import {
  clientTouchpoints, clients, projects, firms, events,
  type TouchpointType, type TouchpointStatus,
} from "@/lib/db/schema";
import { coerceTouchpointDays } from "./tier-rules";

export type TouchpointRow = {
  id: string;
  clientId: string;
  projectId: string | null;
  touchpointType: TouchpointType;
  status: TouchpointStatus;
  dueAt: string;
  completedAt: string | null;
  assignedToUserId: string | null;
  linkedCommsId: string | null;
  title: string;
  notes: string | null;
  skipReason: string | null;
};

function map(r: typeof clientTouchpoints.$inferSelect): TouchpointRow {
  return {
    id: r.id,
    clientId: r.clientId,
    projectId: r.projectId,
    touchpointType: r.touchpointType as TouchpointType,
    status: r.status as TouchpointStatus,
    dueAt: r.dueAt.toISOString(),
    completedAt: r.completedAt?.toISOString() ?? null,
    assignedToUserId: r.assignedToUserId,
    linkedCommsId: r.linkedCommsId,
    title: r.title,
    notes: r.notes,
    skipReason: r.skipReason,
  };
}

/**
 * Pick the touchpoint type for a given offset day, mirroring the firm's
 * touchpoint_schedule.days_after_handover. First 3 offsets → check_in,
 * 180-day → post_handover_survey, 365+ → anniversary.
 */
function pickTypeForOffset(offsetDays: number, idx: number, total: number): TouchpointType {
  if (offsetDays >= 365 || idx === total - 1) return "anniversary";
  if (offsetDays >= 150 && offsetDays < 365) return "post_handover_survey";
  return "check_in";
}

function titleForOffset(offsetDays: number, type: TouchpointType): string {
  switch (type) {
    case "anniversary": return `${offsetDays}-day anniversary`;
    case "post_handover_survey": return `${offsetDays}-day handover survey`;
    case "check_in":
    default: return `${offsetDays}-day check-in`;
  }
}

function addDaysIso(base: Date, days: number): Date {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/**
 * Idempotent: skip insert if a touchpoint already exists for
 * (firm_id, project_id, due_at, touchpoint_type).
 */
export async function generateTouchpointsForProject(
  firmId: string,
  projectId: string,
  handoverAt: Date,
): Promise<{ inserted: number }> {
  return withFirm(firmId, async (tx) => {
    const [firm] = await tx.select({ schedule: firms.touchpointSchedule }).from(firms).where(eq(firms.id, firmId));
    const days = coerceTouchpointDays(firm?.schedule ?? null);

    const [proj] = await tx.select({ clientId: projects.clientId }).from(projects).where(eq(projects.id, projectId));
    if (!proj) return { inserted: 0 };

    let inserted = 0;
    for (let i = 0; i < days.length; i++) {
      const offset = days[i]!;
      const dueAt = addDaysIso(handoverAt, offset);
      const tt = pickTypeForOffset(offset, i, days.length);
      const title = titleForOffset(offset, tt);

      // Idempotent: composite uniqueness on (firm,project,due_at,type)
      const existing = await tx.select({ id: clientTouchpoints.id })
        .from(clientTouchpoints)
        .where(and(
          eq(clientTouchpoints.firmId, firmId),
          eq(clientTouchpoints.projectId, projectId),
          eq(clientTouchpoints.touchpointType, tt),
          eq(clientTouchpoints.dueAt, dueAt),
        ));
      if (existing.length > 0) continue;

      await tx.insert(clientTouchpoints).values({
        firmId,
        clientId: proj.clientId,
        projectId,
        touchpointType: tt,
        status: "scheduled",
        dueAt,
        title,
      });
      inserted++;
    }

    if (inserted > 0) {
      await tx.insert(events).values({
        firmId,
        name: "touchpoint.generated",
        subjectType: "project",
        subjectId: projectId,
        payload: { count: inserted, days },
      });
    }

    return { inserted };
  });
}

export async function listUpcomingTouchpoints(
  firmId: string,
  opts: { userId?: string; withinDays?: number } = {},
): Promise<Array<TouchpointRow & { clientName: string | null; projectName: string | null }>> {
  return withFirm(firmId, async (tx) => {
    const now = new Date();
    const horizon = opts.withinDays ? addDaysIso(now, opts.withinDays) : null;
    const where = [
      eq(clientTouchpoints.status, "scheduled" as TouchpointStatus),
      opts.userId ? eq(clientTouchpoints.assignedToUserId, opts.userId) : undefined,
      gte(clientTouchpoints.dueAt, now),
      horizon ? lte(clientTouchpoints.dueAt, horizon) : undefined,
    ].filter(Boolean);
    const rows = await tx.select({
      t: clientTouchpoints,
      clientName: clients.name,
      projectName: projects.name,
    }).from(clientTouchpoints)
      .leftJoin(clients, eq(clients.id, clientTouchpoints.clientId))
      .leftJoin(projects, eq(projects.id, clientTouchpoints.projectId))
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(asc(clientTouchpoints.dueAt))
      .limit(200);
    return rows.map((r) => ({ ...map(r.t), clientName: r.clientName, projectName: r.projectName }));
  });
}

export async function listTouchpointsForClient(
  firmId: string, clientId: string,
): Promise<TouchpointRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(clientTouchpoints)
      .where(eq(clientTouchpoints.clientId, clientId))
      .orderBy(asc(clientTouchpoints.dueAt))
      .limit(200);
    return rows.map(map);
  });
}

export async function createTouchpoint(
  firmId: string,
  input: {
    clientId: string;
    projectId?: string | null;
    touchpointType: TouchpointType;
    dueAt: Date;
    title: string;
    notes?: string | null;
    assignedToUserId?: string | null;
  },
  actorUserId: string | null,
): Promise<{ ok: true; id: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(clientTouchpoints).values({
      firmId,
      clientId: input.clientId,
      projectId: input.projectId ?? null,
      touchpointType: input.touchpointType,
      status: "scheduled",
      dueAt: input.dueAt,
      title: input.title,
      notes: input.notes ?? null,
      assignedToUserId: input.assignedToUserId ?? null,
      createdByUserId: actorUserId,
    }).returning({ id: clientTouchpoints.id });
    await tx.insert(events).values({
      firmId, name: "touchpoint.created",
      subjectType: "client", subjectId: input.clientId, actorUserId,
      payload: { touchpointId: row!.id, type: input.touchpointType, dueAt: input.dueAt.toISOString() },
    });
    return { ok: true as const, id: row!.id };
  });
}

export async function markTouchpointCompleted(
  firmId: string,
  touchpointId: string,
  userId: string | null,
  opts: { linkedCommsId?: string | null; notes?: string | null } = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(clientTouchpoints).where(eq(clientTouchpoints.id, touchpointId));
    if (!row) return { ok: false as const, error: "not_found" };
    await tx.update(clientTouchpoints).set({
      status: "completed",
      completedAt: new Date(),
      linkedCommsId: opts.linkedCommsId ?? row.linkedCommsId,
      notes: opts.notes ?? row.notes,
      updatedAt: new Date(),
    }).where(eq(clientTouchpoints.id, touchpointId));
    await tx.insert(events).values({
      firmId, name: "touchpoint.completed",
      subjectType: "client", subjectId: row.clientId, actorUserId: userId,
      payload: { touchpointId, type: row.touchpointType, linkedCommsId: opts.linkedCommsId ?? null },
    });
    return { ok: true as const };
  });
}

export async function skipTouchpoint(
  firmId: string,
  touchpointId: string,
  userId: string | null,
  reason: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!reason || reason.trim().length === 0) {
    return { ok: false as const, error: "skip_reason_required" };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(clientTouchpoints).where(eq(clientTouchpoints.id, touchpointId));
    if (!row) return { ok: false as const, error: "not_found" };
    await tx.update(clientTouchpoints).set({
      status: "skipped",
      skipReason: reason,
      updatedAt: new Date(),
    }).where(eq(clientTouchpoints.id, touchpointId));
    await tx.insert(events).values({
      firmId, name: "touchpoint.skipped",
      subjectType: "client", subjectId: row.clientId, actorUserId: userId,
      payload: { touchpointId, reason },
    });
    return { ok: true as const };
  });
}

/**
 * Find earliest-upcoming scheduled touchpoint per client. Used by
 * refreshClientMetrics → clients.next_touchpoint_due_at.
 */
export async function nextTouchpointAtForClient(tx: Tx, firmId: string, clientId: string): Promise<Date | null> {
  const [r] = await tx.select({
    next: dsql<Date | string | null>`MIN(${clientTouchpoints.dueAt})`,
  }).from(clientTouchpoints).where(and(
    eq(clientTouchpoints.firmId, firmId),
    eq(clientTouchpoints.clientId, clientId),
    eq(clientTouchpoints.status, "scheduled" as TouchpointStatus),
  ));
  const v = r?.next;
  if (v == null) return null;
  if (v instanceof Date) return v;
  // postgres-js may return raw string for MIN() of timestamptz under some configs.
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? null : d;
}
