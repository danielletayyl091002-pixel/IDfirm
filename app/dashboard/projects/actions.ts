"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { requirePermission } from "@/lib/auth/permissions";
import {
  createProject, transitionPhase, upsertMilestone, completeMilestone,
  recordMilestoneSignoff, deleteMilestone, bulkSetProjectStatus,
} from "@/lib/db/queries/projects";
import { upsertDailyLog } from "@/lib/db/queries/daily-logs";
import { refreshProjectMetrics } from "@/lib/db/queries/metrics";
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
  const s = await sessionWithRole();
  requirePermission(s, "PROJECT_CREATE");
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
  if (res.ok) {
    // Refresh project metrics out-of-band — this is the canonical
    // trigger-on-phase-change hookup demonstrated in this slice.
    refreshProjectMetrics(s.firmId, projectId).catch(() => {});
    // Slice 3G Part B: refresh financial intelligence snapshot too.
    import("@/lib/db/queries/financial-metrics").then((m) =>
      m.refreshProjectFinancialMetrics(s.firmId, projectId)).catch(() => {});
  }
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

const DailyLogSchema = z.object({
  projectId: z.string().uuid(),
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workDescription: z.string().min(1).max(5000),
  issues: z.string().max(2000).nullable().optional(),
  weather: z.string().max(100).nullable().optional(),
  workersOnSite: z.number().int().min(0).max(500).nullable().optional(),
  tradesPresent: z.array(z.string().max(50)).max(20).optional(),
  hoursWorked: z.string().max(20).nullable().optional(),
  photos: z.array(z.string().uuid()).max(50).optional(),
});

export async function upsertDailyLogAction(raw: unknown) {
  const s = await session();
  const input = DailyLogSchema.parse(raw);
  const res = await upsertDailyLog(s.firmId, s.userId, input);
  // Fire-and-forget metrics refresh — daily logs don't change project
  // metrics directly but surface via total_comms / events; keep them fresh.
  if (res.ok) {
    refreshProjectMetrics(s.firmId, input.projectId).catch(() => {});
    revalidatePath(`/dashboard/projects/${input.projectId}`);
  }
  return res;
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
