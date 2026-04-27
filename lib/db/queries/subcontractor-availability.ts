import { and, asc, desc, eq, gte, lte, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  events, subcontractorAvailability, subcontractorProjectAssignments,
  subcontractors, type Trade,
} from "@/lib/db/schema";

export type AvailabilityRow = {
  id: string;
  subcontractorId: string;
  startDate: string;
  endDate: string;
  kind: "available" | "booked" | "blackout";
  linkedAssignmentId: string | null;
  notes: string | null;
};

function toRow(r: typeof subcontractorAvailability.$inferSelect): AvailabilityRow {
  return {
    id: r.id,
    subcontractorId: r.subcontractorId,
    startDate: r.startDate,
    endDate: r.endDate,
    kind: r.kind as AvailabilityRow["kind"],
    linkedAssignmentId: r.linkedAssignmentId,
    notes: r.notes,
  };
}

export async function listAvailability(firmId: string, subId: string): Promise<AvailabilityRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(subcontractorAvailability)
      .where(eq(subcontractorAvailability.subcontractorId, subId))
      .orderBy(asc(subcontractorAvailability.startDate));
    return rows.map(toRow);
  });
}

export async function getCalendar(
  firmId: string, fromDate: string, toDate: string, trade?: Trade,
): Promise<{ subId: string; subName: string; entries: AvailabilityRow[] }[]> {
  return withFirm(firmId, async (tx) => {
    const subWhere = trade
      ? and(
          eq(subcontractors.status, "active"),
          dsql`${trade}::trade = ANY(${subcontractors.trades})`,
        )
      : eq(subcontractors.status, "active");
    const subs = await tx.select({ id: subcontractors.id, name: subcontractors.name })
      .from(subcontractors).where(subWhere)
      .orderBy(desc(subcontractors.preferred), asc(subcontractors.name));
    if (subs.length === 0) return [];

    const rows = await tx.select().from(subcontractorAvailability)
      .where(and(
        lte(subcontractorAvailability.startDate, toDate),
        gte(subcontractorAvailability.endDate, fromDate),
      ));
    const byId = new Map<string, AvailabilityRow[]>();
    for (const r of rows) {
      const list = byId.get(r.subcontractorId) ?? [];
      list.push(toRow(r));
      byId.set(r.subcontractorId, list);
    }
    return subs.map((s) => ({ subId: s.id, subName: s.name, entries: byId.get(s.id) ?? [] }));
  });
}

export async function markBookedFromAssignment(
  firmId: string, assignmentId: string, actorUserId: string | null,
): Promise<{ ok: true; createdId?: string } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [a] = await tx.select().from(subcontractorProjectAssignments)
      .where(eq(subcontractorProjectAssignments.id, assignmentId));
    if (!a) return { ok: false as const, error: "assignment_not_found" };
    if (!a.startDate || !a.endDate) return { ok: false as const, error: "missing_dates" };
    // Idempotent: skip if same booking already exists.
    const existing = await tx.select().from(subcontractorAvailability)
      .where(and(
        eq(subcontractorAvailability.linkedAssignmentId, assignmentId),
        eq(subcontractorAvailability.kind, "booked"),
      ));
    if (existing.length > 0) return { ok: true as const, createdId: existing[0]!.id };
    const [r] = await tx.insert(subcontractorAvailability).values({
      firmId,
      subcontractorId: a.subcontractorId,
      startDate: a.startDate,
      endDate: a.endDate,
      kind: "booked",
      linkedAssignmentId: assignmentId,
      notes: `Booked from assignment ${assignmentId}`,
    }).returning({ id: subcontractorAvailability.id });
    await tx.insert(events).values({
      firmId, name: "subcontractor.booked", subjectType: "subcontractor",
      subjectId: a.subcontractorId, actorUserId, payload: { assignmentId, availabilityId: r!.id },
    });
    return { ok: true as const, createdId: r!.id };
  });
}

export async function markBlackout(
  firmId: string, subId: string, startDate: string, endDate: string, notes: string | null,
  actorUserId: string | null,
): Promise<AvailabilityRow> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.insert(subcontractorAvailability).values({
      firmId, subcontractorId: subId, startDate, endDate, kind: "blackout", notes,
    }).returning();
    await tx.insert(events).values({
      firmId, name: "subcontractor.blackout_added", subjectType: "subcontractor",
      subjectId: subId, actorUserId, payload: { startDate, endDate },
    });
    return toRow(r!);
  });
}

void or;
