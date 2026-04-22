"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import {
  createProject, transitionPhase, upsertMilestone, completeMilestone,
  recordMilestoneSignoff, deleteMilestone, bulkSetProjectStatus,
} from "@/lib/db/queries/projects";
import { PROJECT_PHASES, type ProjectPhase } from "@/lib/project-execution/phases";
import { parseBulkIds, type BulkActionRes } from "@/lib/validation/bulk";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

const PROJECT_STATUSES = ["active", "on_hold", "completed", "cancelled"] as const;

const CreateProjectSchema = z.object({
  name: z.string().min(1).max(200),
  clientId: z.string().uuid(),
  propertyAddress: z.string().max(500).nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
  ownerUserId: z.string().uuid().nullable().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  targetCompletionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  budgetTotalCents: z.number().int().nonnegative().optional(),
});

export async function createProjectAction(raw: unknown) {
  const s = await session();
  const data = CreateProjectSchema.parse(raw);
  const res = await createProject(s.firmId, data);
  revalidatePath("/dashboard/projects");
  return { ok: true as const, id: res.id };
}

export async function transitionPhaseAction(projectId: string, toPhase: string, notes: string | null) {
  const s = await session();
  z.string().uuid().parse(projectId);
  const phase = z.enum(PROJECT_PHASES as unknown as [ProjectPhase, ...ProjectPhase[]]).parse(toPhase);
  const parsedNotes = notes ? z.string().max(1000).parse(notes) : null;
  const res = await transitionPhase(s.firmId, projectId, phase, s.userId, parsedNotes);
  revalidatePath(`/dashboard/projects/${projectId}`);
  revalidatePath("/dashboard/projects");
  return res;
}

const MilestoneUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  projectId: z.string().uuid(),
  phase: z.enum(PROJECT_PHASES as unknown as [ProjectPhase, ...ProjectPhase[]]),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  milestoneType: z.enum(["phase_start", "phase_complete", "client_signoff", "permit_filed", "permit_approved", "delivery", "inspection", "payment_due", "custom"]).optional(),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  requiresClientSignoff: z.boolean().optional(),
  assignedToUserId: z.string().uuid().nullable().optional(),
  sortOrder: z.number().int().optional(),
});

export async function upsertMilestoneAction(raw: unknown) {
  const s = await session();
  const input = MilestoneUpsertSchema.parse(raw);
  const row = await upsertMilestone(s.firmId, input);
  revalidatePath(`/dashboard/projects/${input.projectId}`);
  return { ok: true as const, milestone: row };
}

export async function completeMilestoneAction(milestoneId: string, projectId: string) {
  const s = await session();
  z.string().uuid().parse(milestoneId);
  z.string().uuid().parse(projectId);
  const res = await completeMilestone(s.firmId, milestoneId, s.userId);
  revalidatePath(`/dashboard/projects/${projectId}`);
  return res;
}

export async function recordMilestoneSignoffAction(milestoneId: string, projectId: string, signedByName: string) {
  const s = await session();
  z.string().uuid().parse(milestoneId);
  z.string().uuid().parse(projectId);
  const name = z.string().min(1).max(200).parse(signedByName);
  const res = await recordMilestoneSignoff(s.firmId, milestoneId, name, s.userId);
  revalidatePath(`/dashboard/projects/${projectId}`);
  return res;
}

export async function deleteMilestoneAction(milestoneId: string, projectId: string) {
  const s = await session();
  z.string().uuid().parse(milestoneId);
  const ok = await deleteMilestone(s.firmId, milestoneId);
  revalidatePath(`/dashboard/projects/${projectId}`);
  return { ok };
}

export async function bulkSetProjectStatusAction(ids: unknown, status: unknown, reason: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  const st = z.enum(PROJECT_STATUSES).parse(status);
  const r = reason == null ? null : z.string().max(1000).parse(reason);
  const affected = await bulkSetProjectStatus(s.firmId, parsed.ids, st, r, s.userId);
  revalidatePath("/dashboard/projects");
  return { ok: true as const, affected };
}
