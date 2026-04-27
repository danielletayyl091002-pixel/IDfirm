import { and, desc, eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  depositProtections, depositReleaseMilestones, projectMilestones,
  disputeEvents,
  type DepositProtectionStatus,
} from "@/lib/db/schema";

// Atomic deposit protection queries (slice 3D.2-A).
// Note: deposit_release events are recorded as dispute_events with a synthetic
// disputeId-style `payload.depositProtectionId` is awkward; we instead emit
// a row with eventType 'deposit.released' on the deposit_protections table —
// BUT we have no events table for protections. We use the protection updated_at
// as the audit and structured payload returned via release helpers.

export type ProtectionRow = {
  id: string;
  projectId: string;
  protectionStatus: DepositProtectionStatus;
  totalDepositCents: number;
  releasedCents: number;
  forfeitedCents: number;
  escrowProvider: string | null;
  escrowReference: string | null;
  forfeitureReason: string | null;
  notes: string | null;
};

function map(r: typeof depositProtections.$inferSelect): ProtectionRow {
  return {
    id: r.id, projectId: r.projectId,
    protectionStatus: r.protectionStatus as DepositProtectionStatus,
    totalDepositCents: r.totalDepositCents,
    releasedCents: r.releasedCents,
    forfeitedCents: r.forfeitedCents,
    escrowProvider: r.escrowProvider,
    escrowReference: r.escrowReference,
    forfeitureReason: r.forfeitureReason,
    notes: r.notes,
  };
}

export async function getByProject(firmId: string, projectId: string): Promise<ProtectionRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(depositProtections)
      .where(eq(depositProtections.projectId, projectId));
    return r ? map(r) : null;
  });
}

export type CreateInput = {
  projectId: string;
  totalDepositCents: number;
  protectionStatus?: DepositProtectionStatus;
  escrowProvider?: string | null;
  escrowReference?: string | null;
  notes?: string | null;
};

export async function createProtection(
  firmId: string, input: CreateInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(depositProtections).values({
      firmId,
      projectId: input.projectId,
      protectionStatus: input.protectionStatus ?? "held_in_escrow",
      totalDepositCents: input.totalDepositCents,
      escrowProvider: input.escrowProvider ?? null,
      escrowReference: input.escrowReference ?? null,
      notes: input.notes ?? null,
    }).returning({ id: depositProtections.id });
    if (!row) return { ok: false as const, error: "insert_failed" };
    return { ok: true as const, id: row.id };
  });
}

export type ScheduleEntry = { milestoneId: string; releasePctBps: number };

export async function scheduleReleases(
  firmId: string, protectionId: string, entries: ScheduleEntry[],
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (entries.length === 0) return { ok: false as const, error: "no_entries" };
  const totalBps = entries.reduce((s, e) => s + e.releasePctBps, 0);
  if (totalBps > 10000) return { ok: false as const, error: "total_exceeds_100pct" };
  return withFirm(firmId, async (tx) => {
    const [p] = await tx.select().from(depositProtections).where(eq(depositProtections.id, protectionId));
    if (!p) return { ok: false as const, error: "not_found" };
    let inserted = 0;
    for (const e of entries) {
      const amt = Math.floor((p.totalDepositCents * e.releasePctBps) / 10000);
      try {
        await tx.insert(depositReleaseMilestones).values({
          firmId,
          depositProtectionId: protectionId,
          milestoneId: e.milestoneId,
          releasePctBps: e.releasePctBps,
          releaseAmountCents: amt,
        });
        inserted++;
      } catch {
        // ignore unique conflicts on (firm_id, deposit_protection_id, milestone_id)
      }
    }
    return { ok: true as const, count: inserted };
  });
}

export async function listSchedule(firmId: string, protectionId: string) {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      drm: depositReleaseMilestones,
      milestoneTitle: projectMilestones.title,
      milestoneStatus: projectMilestones.status,
      milestoneTargetDate: projectMilestones.targetDate,
    }).from(depositReleaseMilestones)
      .leftJoin(projectMilestones, eq(projectMilestones.id, depositReleaseMilestones.milestoneId))
      .where(eq(depositReleaseMilestones.depositProtectionId, protectionId))
      .orderBy(desc(depositReleaseMilestones.createdAt));
    return rows.map((r) => ({
      id: r.drm.id,
      milestoneId: r.drm.milestoneId,
      milestoneTitle: r.milestoneTitle,
      milestoneStatus: r.milestoneStatus,
      milestoneTargetDate: r.milestoneTargetDate,
      releasePctBps: r.drm.releasePctBps,
      releaseAmountCents: r.drm.releaseAmountCents,
      releasedAt: r.drm.releasedAt?.toISOString() ?? null,
      releasedByUserId: r.drm.releasedByUserId,
      notes: r.drm.notes,
    }));
  });
}

export async function releaseAtMilestone(
  firmId: string, protectionId: string, milestoneId: string,
  actorUserId: string | null, notes?: string | null,
): Promise<{ ok: true; releasedCents: number; protectionStatus: DepositProtectionStatus }
       | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [p] = await tx.select().from(depositProtections).where(eq(depositProtections.id, protectionId));
    if (!p) return { ok: false as const, error: "not_found" };
    const [drm] = await tx.select().from(depositReleaseMilestones)
      .where(and(
        eq(depositReleaseMilestones.depositProtectionId, protectionId),
        eq(depositReleaseMilestones.milestoneId, milestoneId),
      ));
    if (!drm) return { ok: false as const, error: "schedule_entry_not_found" };
    if (drm.releasedAt) return { ok: false as const, error: "already_released" };

    await tx.update(depositReleaseMilestones).set({
      releasedAt: new Date(),
      releasedByUserId: actorUserId,
      notes: notes ?? drm.notes,
      updatedAt: new Date(),
    }).where(eq(depositReleaseMilestones.id, drm.id));

    const newReleased = p.releasedCents + drm.releaseAmountCents;
    const remaining = p.totalDepositCents - newReleased - p.forfeitedCents;
    const newStatus: DepositProtectionStatus = remaining <= 0
      ? "fully_released"
      : "partially_released";
    await tx.update(depositProtections).set({
      releasedCents: newReleased,
      protectionStatus: newStatus,
      updatedAt: new Date(),
    }).where(eq(depositProtections.id, protectionId));
    return { ok: true as const, releasedCents: drm.releaseAmountCents, protectionStatus: newStatus };
  });
}

export async function updateStatus(
  firmId: string, id: string, newStatus: DepositProtectionStatus,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(depositProtections).where(eq(depositProtections.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    await tx.update(depositProtections).set({
      protectionStatus: newStatus, updatedAt: new Date(),
    }).where(eq(depositProtections.id, id));
    return { ok: true as const };
  });
}

export async function forfeit(
  firmId: string, id: string, reason: string, amountCents: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!reason || reason.trim().length < 3) return { ok: false as const, error: "reason_required" };
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(depositProtections).where(eq(depositProtections.id, id));
    if (!row) return { ok: false as const, error: "not_found" };
    const nextForfeited = row.forfeitedCents + amountCents;
    if (nextForfeited + row.releasedCents > row.totalDepositCents) {
      return { ok: false as const, error: "exceeds_total" };
    }
    await tx.update(depositProtections).set({
      forfeitedCents: nextForfeited,
      forfeitureReason: reason,
      protectionStatus: "forfeited",
      updatedAt: new Date(),
    }).where(eq(depositProtections.id, id));
    // Avoid unused-warning: dispute events table is intentionally separate.
    void disputeEvents;
    void dsql;
    return { ok: true as const };
  });
}
