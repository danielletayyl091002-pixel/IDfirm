"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import {
  createTask, updateTask, completeTask, reassignTask, cancelTask, bulkUpdateStatus,
  type TaskCreateInput,
} from "@/lib/db/queries/tasks";
import { EntityTypeSchema } from "@/lib/validation/polymorphic";
import { parseBulkIds, type BulkActionRes } from "@/lib/validation/bulk";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

const PrioritySchema = z.enum(["low", "medium", "high", "urgent"]);

const CreateTaskSchema = z.object({
  entityType: EntityTypeSchema.nullable().optional(),
  entityId: z.string().uuid().nullable().optional(),
  title: z.string().min(1).max(200),
  description: z.string().max(5000).nullable().optional(),
  assigneeUserId: z.string().uuid().nullable().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  priority: PrioritySchema.optional(),
});

export async function createTaskAction(raw: unknown) {
  const s = await session();
  const input = CreateTaskSchema.parse(raw) as TaskCreateInput;
  const res = await createTask(s.firmId, s.userId, input);
  revalidatePath("/dashboard/my-tasks");
  if (input.entityType && input.entityId) {
    revalidatePath(`/dashboard/${input.entityType.replace("_", "-")}s/${input.entityId}`);
  }
  return res;
}

export async function updateTaskAction(taskId: string, raw: unknown) {
  const s = await session();
  z.string().uuid().parse(taskId);
  const patch = CreateTaskSchema.partial().parse(raw);
  const ok = await updateTask(s.firmId, taskId, patch);
  revalidatePath("/dashboard/my-tasks");
  return { ok };
}

export async function completeTaskAction(taskId: string) {
  const s = await session();
  z.string().uuid().parse(taskId);
  const ok = await completeTask(s.firmId, taskId, s.userId);
  revalidatePath("/dashboard/my-tasks");
  return { ok };
}

export async function reassignTaskAction(taskId: string, newAssigneeUserId: string | null) {
  const s = await session();
  z.string().uuid().parse(taskId);
  if (newAssigneeUserId) z.string().uuid().parse(newAssigneeUserId);
  const ok = await reassignTask(s.firmId, taskId, newAssigneeUserId, s.userId);
  revalidatePath("/dashboard/my-tasks");
  return { ok };
}

export async function cancelTaskAction(taskId: string) {
  const s = await session();
  z.string().uuid().parse(taskId);
  const ok = await cancelTask(s.firmId, taskId, s.userId);
  revalidatePath("/dashboard/my-tasks");
  return { ok };
}

export async function bulkUpdateTaskStatusAction(ids: unknown, status: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  const st = z.enum(["pending", "in_progress", "completed", "cancelled"]).parse(status);
  const affected = await bulkUpdateStatus(s.firmId, parsed.ids, st, s.userId);
  revalidatePath("/dashboard/my-tasks");
  return { ok: true as const, affected };
}
