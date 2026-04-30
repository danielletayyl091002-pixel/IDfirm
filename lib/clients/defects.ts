/**
 * Defect management within a DLP. Status transition validated.
 * Cannot close from 'reported' — must progress through review first.
 */
import { and, asc, desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  defects, dlpRecords, events,
  type DefectStatus, type DefectSeverity,
} from "@/lib/db/schema";

export type DefectRow = {
  id: string;
  projectId: string;
  dlpId: string | null;
  status: DefectStatus;
  severity: DefectSeverity;
  title: string;
  description: string;
  location: string | null;
  raisedByUserId: string | null;
  raisedByParty: string;
  raisedAt: string;
  assignedSubcontractorId: string | null;
  assignedUserId: string | null;
  scheduledFixDate: string | null;
  fixedAt: string | null;
  closedAt: string | null;
  closedByUserId: string | null;
  fixSummary: string | null;
  fixCostCents: number | null;
};

function map(r: typeof defects.$inferSelect): DefectRow {
  return {
    id: r.id, projectId: r.projectId, dlpId: r.dlpId,
    status: r.status as DefectStatus, severity: r.severity as DefectSeverity,
    title: r.title, description: r.description, location: r.location,
    raisedByUserId: r.raisedByUserId, raisedByParty: r.raisedByParty,
    raisedAt: r.raisedAt.toISOString(),
    assignedSubcontractorId: r.assignedSubcontractorId,
    assignedUserId: r.assignedUserId,
    scheduledFixDate: r.scheduledFixDate,
    fixedAt: r.fixedAt?.toISOString() ?? null,
    closedAt: r.closedAt?.toISOString() ?? null,
    closedByUserId: r.closedByUserId,
    fixSummary: r.fixSummary,
    fixCostCents: r.fixCostCents,
  };
}

const VALID_TRANSITIONS: Record<DefectStatus, DefectStatus[]> = {
  reported: ["under_review", "fix_scheduled", "disputed", "closed"],
  under_review: ["fix_scheduled", "fixed", "disputed", "closed"],
  fix_scheduled: ["fixed", "disputed", "closed"],
  fixed: ["closed", "disputed"],
  disputed: ["under_review", "fix_scheduled", "closed"],
  closed: [],
};

export function canTransitionDefect(from: DefectStatus, to: DefectStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export async function listDefects(
  firmId: string,
  opts: { dlpId?: string; projectId?: string; status?: DefectStatus } = {},
): Promise<DefectRow[]> {
  return withFirm(firmId, async (tx) => {
    const where = [
      opts.dlpId ? eq(defects.dlpId, opts.dlpId) : undefined,
      opts.projectId ? eq(defects.projectId, opts.projectId) : undefined,
      opts.status ? eq(defects.status, opts.status) : undefined,
    ].filter(Boolean);
    const rows = await tx.select().from(defects)
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(desc(defects.raisedAt))
      .limit(200);
    return rows.map(map);
  });
}

export async function getDefect(firmId: string, id: string): Promise<DefectRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(defects).where(eq(defects.id, id));
    return r ? map(r) : null;
  });
}

export async function raiseDefect(
  firmId: string,
  projectId: string,
  raisedByContext: { userId: string | null; party: "firm" | "client" },
  severity: DefectSeverity,
  title: string,
  description: string,
  opts: { location?: string | null } = {},
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!title || title.trim().length === 0) return { ok: false as const, error: "title_required" };
  if (!description || description.trim().length === 0) return { ok: false as const, error: "description_required" };
  return withFirm(firmId, async (tx) => {
    // Lookup the DLP for the project — required for raising a defect.
    const [dlp] = await tx.select({ id: dlpRecords.id }).from(dlpRecords)
      .where(and(eq(dlpRecords.firmId, firmId), eq(dlpRecords.projectId, projectId)));
    if (!dlp) return { ok: false as const, error: "no_dlp_for_project" };

    const [row] = await tx.insert(defects).values({
      firmId, projectId, dlpId: dlp.id,
      status: "reported", severity, title, description,
      location: opts.location ?? null,
      raisedByUserId: raisedByContext.userId,
      raisedByParty: raisedByContext.party,
    }).returning({ id: defects.id });

    await tx.insert(events).values({
      firmId, name: "defect.raised",
      subjectType: "project", subjectId: projectId, actorUserId: raisedByContext.userId,
      payload: { defectId: row!.id, severity, title, party: raisedByContext.party },
    });

    return { ok: true as const, id: row!.id };
  });
}

export async function updateDefectStatus(
  firmId: string,
  defectId: string,
  newStatus: DefectStatus,
  userId: string | null,
  payload: Record<string, unknown> = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(defects).where(eq(defects.id, defectId));
    if (!row) return { ok: false as const, error: "not_found" };
    const fromStatus = row.status as DefectStatus;
    if (!canTransitionDefect(fromStatus, newStatus)) {
      return { ok: false as const, error: `invalid_transition:${fromStatus}->${newStatus}` };
    }
    const patch: Partial<typeof defects.$inferInsert> = {
      status: newStatus, updatedAt: new Date(),
    };
    if (newStatus === "fixed") patch.fixedAt = new Date();
    await tx.update(defects).set(patch).where(eq(defects.id, defectId));
    await tx.insert(events).values({
      firmId, name: "defect.status_changed",
      subjectType: "project", subjectId: row.projectId, actorUserId: userId,
      payload: { defectId, from: fromStatus, to: newStatus, ...payload },
    });
    return { ok: true as const };
  });
}

export async function assignDefectFix(
  firmId: string,
  defectId: string,
  opts: { subcontractorId?: string | null; userId?: string | null; scheduledFixDate: string },
  actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.scheduledFixDate)) {
    return { ok: false as const, error: "invalid_scheduled_fix_date" };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(defects).where(eq(defects.id, defectId));
    if (!row) return { ok: false as const, error: "not_found" };
    await tx.update(defects).set({
      assignedSubcontractorId: opts.subcontractorId ?? null,
      assignedUserId: opts.userId ?? null,
      scheduledFixDate: opts.scheduledFixDate,
      status: row.status === "reported" || row.status === "under_review" ? "fix_scheduled" : row.status,
      updatedAt: new Date(),
    }).where(eq(defects.id, defectId));
    await tx.insert(events).values({
      firmId, name: "defect.fix_assigned",
      subjectType: "project", subjectId: row.projectId, actorUserId,
      payload: {
        defectId,
        subcontractorId: opts.subcontractorId ?? null,
        userId: opts.userId ?? null,
        scheduledFixDate: opts.scheduledFixDate,
      },
    });
    return { ok: true as const };
  });
}

/**
 * STATUS RULE: cannot close from 'reported' directly. Must go through
 * 'under_review' or 'fix_scheduled'/'fixed'/'disputed' first.
 */
export async function closeDefect(
  firmId: string,
  defectId: string,
  userId: string | null,
  fixSummary: string,
  opts: { costCents?: number | null } = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!fixSummary || fixSummary.trim().length < 5) {
    return { ok: false as const, error: "fix_summary_required" };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(defects).where(eq(defects.id, defectId));
    if (!row) return { ok: false as const, error: "not_found" };
    const fromStatus = row.status as DefectStatus;
    if (fromStatus === "reported") {
      return { ok: false as const, error: "cannot_close_from_reported" };
    }
    if (fromStatus === "closed") return { ok: false as const, error: "already_closed" };
    if (!canTransitionDefect(fromStatus, "closed")) {
      return { ok: false as const, error: `invalid_transition:${fromStatus}->closed` };
    }
    await tx.update(defects).set({
      status: "closed",
      closedAt: new Date(),
      closedByUserId: userId,
      fixSummary,
      fixCostCents: opts.costCents ?? null,
      updatedAt: new Date(),
    }).where(eq(defects.id, defectId));
    await tx.insert(events).values({
      firmId, name: "defect.closed",
      subjectType: "project", subjectId: row.projectId, actorUserId: userId,
      payload: { defectId, fixSummary, costCents: opts.costCents ?? null, from: fromStatus },
    });
    return { ok: true as const };
  });
}

// Touch unused for tree-shake friendliness when consumers don't use them.
void asc;
