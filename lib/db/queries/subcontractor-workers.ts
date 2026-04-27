import { and, desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  events, subcontractorWorkers,
  type Trade, type WorkerStatus,
  type WorkPermitType, type WorkPermitStatus,
} from "@/lib/db/schema";

export type WorkerInput = {
  subcontractorId: string;
  name: string;
  role?: string | null;
  phone?: string | null;
  nricLast4?: string | null;
  trade?: Trade | null;
  hiredAt?: string | null;
  notes?: string | null;
};

export type WorkerRow = {
  id: string;
  subcontractorId: string;
  name: string;
  role: string | null;
  phone: string | null;
  nricLast4: string | null;
  trade: Trade | null;
  status: WorkerStatus;
  hiredAt: string | null;
  terminatedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  // 0020 — MOM work permit fields surfaced for UI columns.
  nationality: string | null;
  workPermitType: WorkPermitType;
  workPermitNumber: string | null;
  workPermitExpiryDate: string | null;
  workPermitStatus: WorkPermitStatus;
};

function toRow(r: typeof subcontractorWorkers.$inferSelect): WorkerRow {
  return {
    id: r.id,
    subcontractorId: r.subcontractorId,
    name: r.name,
    role: r.role,
    phone: r.phone,
    nricLast4: r.nricLast4,
    trade: r.trade as Trade | null,
    status: r.status,
    hiredAt: r.hiredAt,
    terminatedAt: r.terminatedAt,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    nationality: r.nationality,
    workPermitType: r.workPermitType as WorkPermitType,
    workPermitNumber: r.workPermitNumber,
    workPermitExpiryDate: r.workPermitExpiryDate,
    workPermitStatus: r.workPermitStatus as WorkPermitStatus,
  };
}

export async function listWorkers(firmId: string, subId: string): Promise<WorkerRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(subcontractorWorkers)
      .where(eq(subcontractorWorkers.subcontractorId, subId))
      .orderBy(desc(subcontractorWorkers.createdAt));
    return rows.map(toRow);
  });
}

export async function createWorker(
  firmId: string, input: WorkerInput, actorUserId: string | null,
): Promise<WorkerRow> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.insert(subcontractorWorkers).values({
      firmId,
      subcontractorId: input.subcontractorId,
      name: input.name,
      role: input.role ?? null,
      phone: input.phone ?? null,
      nricLast4: input.nricLast4 ?? null,
      trade: input.trade ?? null,
      hiredAt: input.hiredAt ?? null,
      notes: input.notes ?? null,
    }).returning();
    await tx.insert(events).values({
      firmId, name: "subcontractor.worker_added", subjectType: "subcontractor",
      subjectId: input.subcontractorId, actorUserId, payload: { workerId: r!.id },
    });
    return toRow(r!);
  });
}

export async function updateWorker(
  firmId: string, id: string, patch: Partial<WorkerInput>, actorUserId: string | null,
): Promise<WorkerRow | null> {
  return withFirm(firmId, async (tx) => {
    const upd: Partial<typeof subcontractorWorkers.$inferInsert> = { updatedAt: new Date() };
    if (patch.name !== undefined) upd.name = patch.name;
    if (patch.role !== undefined) upd.role = patch.role ?? null;
    if (patch.phone !== undefined) upd.phone = patch.phone ?? null;
    if (patch.nricLast4 !== undefined) upd.nricLast4 = patch.nricLast4 ?? null;
    if (patch.trade !== undefined) upd.trade = patch.trade ?? null;
    if (patch.hiredAt !== undefined) upd.hiredAt = patch.hiredAt ?? null;
    if (patch.notes !== undefined) upd.notes = patch.notes ?? null;
    const [r] = await tx.update(subcontractorWorkers).set(upd).where(eq(subcontractorWorkers.id, id)).returning();
    if (!r) return null;
    await tx.insert(events).values({
      firmId, name: "subcontractor.worker_updated", subjectType: "subcontractor",
      subjectId: r.subcontractorId, actorUserId, payload: { workerId: id },
    });
    return toRow(r);
  });
}

export async function terminateWorker(
  firmId: string, id: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const [r] = await tx.update(subcontractorWorkers).set({
      status: "terminated", terminatedAt: today, updatedAt: new Date(),
    }).where(and(
      eq(subcontractorWorkers.id, id),
    )).returning();
    if (!r) return { ok: false as const, error: "not_found" };
    await tx.insert(events).values({
      firmId, name: "subcontractor.worker_terminated", subjectType: "subcontractor",
      subjectId: r.subcontractorId, actorUserId, payload: { workerId: id },
    });
    return { ok: true as const };
  });
}
