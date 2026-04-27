import { and, asc, eq, lte, sql as dsql, gte, inArray } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  subcontractorWorkers, subcontractors, events,
  type WorkPermitType, type WorkPermitStatus,
} from "@/lib/db/schema";

// MOM work-permit queries on subcontractor_workers (slice 3D.2-A).

export type WorkPermitRow = {
  workerId: string;
  workerName: string;
  subcontractorId: string;
  subcontractorName: string | null;
  nationality: string | null;
  workPermitType: WorkPermitType;
  workPermitNumber: string | null;
  workPermitExpiryDate: string | null;
  workPermitStatus: WorkPermitStatus;
};

function classify(expiry: string | null): WorkPermitStatus {
  if (!expiry) return "not_applicable";
  const today = new Date().toISOString().slice(0, 10);
  if (expiry < today) return "expired";
  const cutoff = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  if (expiry <= cutoff) return "expiring_soon";
  return "valid";
}

export type UpdatePermitInput = {
  workPermitType?: WorkPermitType;
  workPermitNumber?: string | null;
  workPermitExpiryDate?: string | null;
  nationality?: string | null;
  passportNumberMasked?: string | null;
  nricOrFinMasked?: string | null;
  basicSalaryCents?: number | null;
};

export async function updateWorkPermit(
  firmId: string, workerId: string, input: UpdatePermitInput, actorUserId: string | null,
): Promise<{ ok: true; computedStatus: WorkPermitStatus } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [w] = await tx.select().from(subcontractorWorkers).where(eq(subcontractorWorkers.id, workerId));
    if (!w) return { ok: false as const, error: "not_found" };
    const newExpiry = input.workPermitExpiryDate ?? w.workPermitExpiryDate;
    const newType = input.workPermitType ?? (w.workPermitType as WorkPermitType);
    const computed: WorkPermitStatus = newType === "not_applicable"
      ? "not_applicable"
      : classify(newExpiry);

    const patch: Partial<typeof subcontractorWorkers.$inferInsert> = {
      updatedAt: new Date(),
      workPermitStatus: computed,
    };
    if (input.workPermitType !== undefined) patch.workPermitType = input.workPermitType;
    if (input.workPermitNumber !== undefined) patch.workPermitNumber = input.workPermitNumber;
    if (input.workPermitExpiryDate !== undefined) patch.workPermitExpiryDate = input.workPermitExpiryDate;
    if (input.nationality !== undefined) patch.nationality = input.nationality;
    if (input.passportNumberMasked !== undefined) patch.passportNumberMasked = input.passportNumberMasked;
    if (input.nricOrFinMasked !== undefined) patch.nricOrFinMasked = input.nricOrFinMasked;
    if (input.basicSalaryCents !== undefined) patch.basicSalaryCents = input.basicSalaryCents;

    await tx.update(subcontractorWorkers).set(patch).where(eq(subcontractorWorkers.id, workerId));

    // Emit a lightweight audit event into the generic events table.
    await tx.insert(events).values({
      firmId, name: "work_permit.updated",
      payload: {
        workerId,
        workPermitType: newType,
        expiry: newExpiry,
        computedStatus: computed,
        actorUserId,
      },
    });
    return { ok: true as const, computedStatus: computed };
  });
}

export async function getWorkerPermit(firmId: string, workerId: string): Promise<WorkPermitRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({
      worker: subcontractorWorkers,
      subName: subcontractors.name,
    }).from(subcontractorWorkers)
      .leftJoin(subcontractors, eq(subcontractors.id, subcontractorWorkers.subcontractorId))
      .where(eq(subcontractorWorkers.id, workerId));
    if (!r) return null;
    return {
      workerId: r.worker.id,
      workerName: r.worker.name,
      subcontractorId: r.worker.subcontractorId,
      subcontractorName: r.subName,
      nationality: r.worker.nationality,
      workPermitType: r.worker.workPermitType as WorkPermitType,
      workPermitNumber: r.worker.workPermitNumber,
      workPermitExpiryDate: r.worker.workPermitExpiryDate,
      workPermitStatus: r.worker.workPermitStatus as WorkPermitStatus,
    };
  });
}

export async function listExpiring(firmId: string, days: number): Promise<WorkPermitRow[]> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const cutoff = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    const rows = await tx.select({ worker: subcontractorWorkers, subName: subcontractors.name })
      .from(subcontractorWorkers)
      .leftJoin(subcontractors, eq(subcontractors.id, subcontractorWorkers.subcontractorId))
      .where(and(
        gte(subcontractorWorkers.workPermitExpiryDate, today),
        lte(subcontractorWorkers.workPermitExpiryDate, cutoff),
        inArray(subcontractorWorkers.workPermitStatus, ["valid", "expiring_soon", "pending_renewal"]),
      ))
      .orderBy(asc(subcontractorWorkers.workPermitExpiryDate));
    return rows.map((r) => ({
      workerId: r.worker.id, workerName: r.worker.name,
      subcontractorId: r.worker.subcontractorId, subcontractorName: r.subName,
      nationality: r.worker.nationality,
      workPermitType: r.worker.workPermitType as WorkPermitType,
      workPermitNumber: r.worker.workPermitNumber,
      workPermitExpiryDate: r.worker.workPermitExpiryDate,
      workPermitStatus: r.worker.workPermitStatus as WorkPermitStatus,
    }));
  });
}

export async function listExpired(firmId: string): Promise<WorkPermitRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({ worker: subcontractorWorkers, subName: subcontractors.name })
      .from(subcontractorWorkers)
      .leftJoin(subcontractors, eq(subcontractors.id, subcontractorWorkers.subcontractorId))
      .where(eq(subcontractorWorkers.workPermitStatus, "expired"))
      .orderBy(asc(subcontractorWorkers.workPermitExpiryDate));
    return rows.map((r) => ({
      workerId: r.worker.id, workerName: r.worker.name,
      subcontractorId: r.worker.subcontractorId, subcontractorName: r.subName,
      nationality: r.worker.nationality,
      workPermitType: r.worker.workPermitType as WorkPermitType,
      workPermitNumber: r.worker.workPermitNumber,
      workPermitExpiryDate: r.worker.workPermitExpiryDate,
      workPermitStatus: r.worker.workPermitStatus as WorkPermitStatus,
    }));
  });
}

/**
 * Bulk recompute work_permit_status from current expiry. Pure SQL CASE so we
 * touch every row in one statement.
 */
export async function bulkRefreshStatuses(firmId: string): Promise<{ updated: number }> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const r = await tx.execute(dsql`
      UPDATE subcontractor_workers
      SET work_permit_status = CASE
        WHEN work_permit_type = 'not_applicable' THEN 'not_applicable'::work_permit_status
        WHEN work_permit_status = 'cancelled' THEN 'cancelled'::work_permit_status
        WHEN work_permit_status = 'pending_renewal' THEN 'pending_renewal'::work_permit_status
        WHEN work_permit_expiry_date IS NULL THEN 'not_applicable'::work_permit_status
        WHEN work_permit_expiry_date < ${today}::date THEN 'expired'::work_permit_status
        WHEN work_permit_expiry_date <= ${in30}::date THEN 'expiring_soon'::work_permit_status
        ELSE 'valid'::work_permit_status
      END,
      updated_at = now()
      WHERE firm_id = ${firmId}::uuid
    `);
    // postgres-js returns rowCount on the result via a count property in some
    // versions. We don't have it reliably, so re-count via SELECT.
    void r;
    const [n] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(subcontractorWorkers);
    return { updated: n?.n ?? 0 };
  });
}
