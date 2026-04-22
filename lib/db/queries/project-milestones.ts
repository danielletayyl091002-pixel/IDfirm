import { eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { projectMilestones, events } from "@/lib/db/schema";
import type { ProjectPhase } from "@/lib/project-execution/phases";

/**
 * Milestone CRUD + lifecycle helpers, split from projects.ts to keep each
 * file under the 300-line cap. All functions enforce firm ownership via
 * withFirm / RLS.
 */

export type MilestoneType = "phase_start" | "phase_complete" | "client_signoff"
  | "permit_filed" | "permit_approved" | "delivery" | "inspection" | "payment_due" | "custom";

export type MilestoneUpsert = {
  id?: string;
  projectId: string;
  phase: ProjectPhase;
  title: string;
  description?: string | null;
  milestoneType?: MilestoneType;
  targetDate?: string | null;
  requiresClientSignoff?: boolean;
  assignedToUserId?: string | null;
  sortOrder?: number;
};

export async function upsertMilestone(firmId: string, input: MilestoneUpsert) {
  return withFirm(firmId, async (tx) => {
    if (input.id) {
      const [row] = await tx.update(projectMilestones).set({
        title: input.title,
        description: input.description ?? null,
        milestoneType: input.milestoneType ?? "custom",
        targetDate: input.targetDate ?? null,
        requiresClientSignoff: input.requiresClientSignoff ?? false,
        assignedToUserId: input.assignedToUserId ?? null,
        sortOrder: input.sortOrder ?? 0,
        updatedAt: new Date(),
      }).where(eq(projectMilestones.id, input.id)).returning();
      return row ?? null;
    }
    const [row] = await tx.insert(projectMilestones).values({
      firmId,
      projectId: input.projectId,
      phase: input.phase,
      milestoneType: input.milestoneType ?? "custom",
      title: input.title,
      description: input.description ?? null,
      targetDate: input.targetDate ?? null,
      requiresClientSignoff: input.requiresClientSignoff ?? false,
      assignedToUserId: input.assignedToUserId ?? null,
      sortOrder: input.sortOrder ?? 0,
    }).returning();
    return row;
  });
}

/**
 * Complete a milestone. If requires_client_signoff is true and signoff has
 * not yet been recorded, status moves to 'in_progress' rather than
 * 'completed' — completion requires the signoff row.
 */
export async function completeMilestone(firmId: string, milestoneId: string, userId: string) {
  return withFirm(firmId, async (tx) => {
    const [m] = await tx.select().from(projectMilestones).where(eq(projectMilestones.id, milestoneId));
    if (!m) return { ok: false as const, error: "not_found" };

    const today = new Date().toISOString().slice(0, 10);
    if (m.requiresClientSignoff && !m.signedOffAt) {
      await tx.update(projectMilestones).set({
        status: "in_progress", updatedAt: new Date(),
      }).where(eq(projectMilestones.id, milestoneId));
      await tx.insert(events).values({
        firmId, name: "project.milestone_awaiting_signoff",
        subjectType: "project", subjectId: m.projectId, actorUserId: userId,
        payload: { milestoneId, title: m.title },
      });
      return { ok: true as const, requiresSignoff: true };
    }

    await tx.update(projectMilestones).set({
      status: "completed", completedDate: today, updatedAt: new Date(),
    }).where(eq(projectMilestones.id, milestoneId));
    await tx.insert(events).values({
      firmId, name: "project.milestone_completed",
      subjectType: "project", subjectId: m.projectId, actorUserId: userId,
      payload: { milestoneId, title: m.title },
    });
    return { ok: true as const, requiresSignoff: false };
  });
}

/** Record a client signoff. Dashboard-only for this slice; portal flow lands later. */
export async function recordMilestoneSignoff(firmId: string, milestoneId: string, signedByName: string, userId: string) {
  return withFirm(firmId, async (tx) => {
    const [m] = await tx.select().from(projectMilestones).where(eq(projectMilestones.id, milestoneId));
    if (!m) return { ok: false as const, error: "not_found" };
    if (!m.requiresClientSignoff) return { ok: false as const, error: "signoff_not_required" };

    const today = new Date().toISOString().slice(0, 10);
    await tx.update(projectMilestones).set({
      status: "completed",
      completedDate: today,
      signedOffAt: new Date(),
      signedOffByName: signedByName,
      updatedAt: new Date(),
    }).where(eq(projectMilestones.id, milestoneId));

    await tx.insert(events).values({
      firmId, name: "project.milestone_signed_off",
      subjectType: "project", subjectId: m.projectId, actorUserId: userId,
      payload: { milestoneId, title: m.title, signedByName },
    });
    return { ok: true as const };
  });
}

export async function deleteMilestone(firmId: string, milestoneId: string) {
  return withFirm(firmId, async (tx) => {
    const res = await tx.delete(projectMilestones).where(eq(projectMilestones.id, milestoneId)).returning({ id: projectMilestones.id });
    return res.length > 0;
  });
}
