/**
 * Defects Liability Period (DLP) lifecycle.
 * One DLP per project (UNIQUE firm_id, project_id). Idempotent on create.
 */
import { and, asc, eq, lte, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  dlpRecords, projects, clients, firms, events,
  type DlpStatus,
} from "@/lib/db/schema";

export type DLPRow = {
  id: string;
  projectId: string;
  clientId: string;
  status: DlpStatus;
  startDate: string;
  endDate: string;
  durationMonths: number;
  closedAt: string | null;
  closedByUserId: string | null;
  closureSummary: string | null;
  extensionReason: string | null;
  waiverReason: string | null;
};

function map(r: typeof dlpRecords.$inferSelect): DLPRow {
  return {
    id: r.id,
    projectId: r.projectId,
    clientId: r.clientId,
    status: r.status as DlpStatus,
    startDate: r.startDate,
    endDate: r.endDate,
    durationMonths: r.durationMonths,
    closedAt: r.closedAt?.toISOString() ?? null,
    closedByUserId: r.closedByUserId,
    closureSummary: r.closureSummary,
    extensionReason: r.extensionReason,
    waiverReason: r.waiverReason,
  };
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addMonthsIso(base: Date, months: number): string {
  const d = new Date(base);
  d.setUTCMonth(d.getUTCMonth() + months);
  return isoDate(d);
}

/**
 * Idempotent: returns existing DLP for project if one already exists.
 * Otherwise creates with firm.dlp_default_months.
 */
export async function createDLPForProject(
  firmId: string,
  projectId: string,
  handoverAt: Date,
): Promise<{ ok: true; id: string; created: boolean } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [existing] = await tx.select().from(dlpRecords)
      .where(and(eq(dlpRecords.firmId, firmId), eq(dlpRecords.projectId, projectId)));
    if (existing) return { ok: true as const, id: existing.id, created: false };

    const [proj] = await tx.select({ clientId: projects.clientId }).from(projects).where(eq(projects.id, projectId));
    if (!proj) return { ok: false as const, error: "project_not_found" };
    const [firm] = await tx.select({ months: firms.dlpDefaultMonths }).from(firms).where(eq(firms.id, firmId));
    const months = firm?.months ?? 12;

    const start = isoDate(handoverAt);
    const end = addMonthsIso(handoverAt, months);

    const [row] = await tx.insert(dlpRecords).values({
      firmId, projectId, clientId: proj.clientId,
      status: "active",
      startDate: start, endDate: end, durationMonths: months,
    }).returning({ id: dlpRecords.id });

    await tx.insert(events).values({
      firmId, name: "dlp.created",
      subjectType: "project", subjectId: projectId,
      payload: { dlpId: row!.id, durationMonths: months, startDate: start, endDate: end },
    });

    return { ok: true as const, id: row!.id, created: true };
  });
}

export async function listActiveDLPs(
  firmId: string, opts: { expiringWithinDays?: number } = {},
): Promise<Array<DLPRow & { projectName: string | null; clientName: string | null }>> {
  return withFirm(firmId, async (tx) => {
    const where = [
      eq(dlpRecords.status, "active" as DlpStatus),
      opts.expiringWithinDays !== undefined
        ? lte(dlpRecords.endDate, addMonthsIsoDate(new Date(), 0, opts.expiringWithinDays))
        : undefined,
    ].filter(Boolean);
    const rows = await tx.select({
      d: dlpRecords, projectName: projects.name, clientName: clients.name,
    }).from(dlpRecords)
      .leftJoin(projects, eq(projects.id, dlpRecords.projectId))
      .leftJoin(clients, eq(clients.id, dlpRecords.clientId))
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(asc(dlpRecords.endDate))
      .limit(200);
    return rows.map((r) => ({ ...map(r.d), projectName: r.projectName, clientName: r.clientName }));
  });
}

function addMonthsIsoDate(base: Date, months: number, days: number = 0): string {
  const d = new Date(base);
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function getDLPForProject(
  firmId: string, projectId: string,
): Promise<DLPRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(dlpRecords)
      .where(and(eq(dlpRecords.firmId, firmId), eq(dlpRecords.projectId, projectId)));
    return r ? map(r) : null;
  });
}

export async function listDLPsForClient(firmId: string, clientId: string): Promise<DLPRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(dlpRecords)
      .where(eq(dlpRecords.clientId, clientId))
      .orderBy(asc(dlpRecords.endDate));
    return rows.map(map);
  });
}

export async function closeDLP(
  firmId: string, dlpId: string, userId: string | null, summary: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!summary || summary.trim().length < 5) {
    return { ok: false as const, error: "closure_summary_required" };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(dlpRecords).where(eq(dlpRecords.id, dlpId));
    if (!row) return { ok: false as const, error: "not_found" };
    if (row.status === "closed") return { ok: false as const, error: "already_closed" };
    await tx.update(dlpRecords).set({
      status: "closed",
      closedAt: new Date(),
      closedByUserId: userId,
      closureSummary: summary,
      updatedAt: new Date(),
    }).where(eq(dlpRecords.id, dlpId));
    await tx.insert(events).values({
      firmId, name: "dlp.closed",
      subjectType: "project", subjectId: row.projectId, actorUserId: userId,
      payload: { dlpId, summary },
    });
    return { ok: true as const };
  });
}

export async function extendDLP(
  firmId: string, dlpId: string, newEndDate: string, reason: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!reason || reason.trim().length === 0) {
    return { ok: false as const, error: "extension_reason_required" };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newEndDate)) {
    return { ok: false as const, error: "invalid_end_date" };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(dlpRecords).where(eq(dlpRecords.id, dlpId));
    if (!row) return { ok: false as const, error: "not_found" };
    if (row.status === "closed") return { ok: false as const, error: "cannot_extend_closed" };
    if (newEndDate <= row.endDate) return { ok: false as const, error: "new_end_date_must_be_after_current" };
    await tx.update(dlpRecords).set({
      status: "extended",
      endDate: newEndDate,
      extensionReason: reason,
      updatedAt: new Date(),
    }).where(eq(dlpRecords.id, dlpId));
    await tx.insert(events).values({
      firmId, name: "dlp.extended",
      subjectType: "project", subjectId: row.projectId,
      payload: { dlpId, newEndDate, reason, previousEndDate: row.endDate },
    });
    return { ok: true as const };
  });
}

/**
 * Boolean gate: deposits/retention can only be released after the project's
 * DLP is closed. Returns true when a DLP exists with status='closed'.
 */
export async function gateRetentionRelease(firmId: string, projectId: string): Promise<boolean> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ status: dlpRecords.status }).from(dlpRecords)
      .where(and(eq(dlpRecords.firmId, firmId), eq(dlpRecords.projectId, projectId)));
    return r?.status === "closed";
  });
}

// Touch unused import to silence TS checker.
void dsql;
