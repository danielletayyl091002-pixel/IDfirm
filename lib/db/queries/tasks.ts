import { and, asc, desc, eq, inArray, isNotNull, isNull, sql as dsql, or, gte, lte, lt, not } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { tasks, users, events, type PolyEntityType } from "@/lib/db/schema";
import { requireEntity } from "@/lib/db/polymorphic";

export type TaskRow = {
  id: string;
  entityType: string | null;
  entityId: string | null;
  title: string;
  description: string | null;
  assigneeUserId: string | null;
  assigneeName: string | null;
  createdByUserId: string;
  dueDate: string | null;
  priority: "low" | "medium" | "high" | "urgent";
  status: "pending" | "in_progress" | "completed" | "cancelled";
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const baseSelect = {
  id: tasks.id,
  entityType: tasks.entityType,
  entityId: tasks.entityId,
  title: tasks.title,
  description: tasks.description,
  assigneeUserId: tasks.assigneeUserId,
  assigneeName: users.name,
  createdByUserId: tasks.createdByUserId,
  dueDate: tasks.dueDate,
  priority: tasks.priority,
  status: tasks.status,
  completedAt: tasks.completedAt,
  createdAt: tasks.createdAt,
  updatedAt: tasks.updatedAt,
};

type RawRow = {
  id: string; entityType: string | null; entityId: string | null;
  title: string; description: string | null;
  assigneeUserId: string | null; assigneeName: string | null;
  createdByUserId: string; dueDate: string | null;
  priority: string; status: string;
  completedAt: Date | null; createdAt: Date; updatedAt: Date;
};

function toRow(r: RawRow): TaskRow {
  return {
    id: r.id,
    entityType: r.entityType,
    entityId: r.entityId,
    title: r.title,
    description: r.description,
    assigneeUserId: r.assigneeUserId,
    assigneeName: r.assigneeName,
    createdByUserId: r.createdByUserId,
    dueDate: r.dueDate,
    priority: r.priority as TaskRow["priority"],
    status: r.status as TaskRow["status"],
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function listForEntity(firmId: string, entityType: PolyEntityType, entityId: string): Promise<TaskRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select(baseSelect)
      .from(tasks)
      .leftJoin(users, eq(users.id, tasks.assigneeUserId))
      .where(and(eq(tasks.entityType, entityType), eq(tasks.entityId, entityId)))
      .orderBy(
        // Open first (pending + in_progress), then completed.
        desc(dsql`CASE WHEN ${tasks.status} IN ('pending','in_progress') THEN 1 ELSE 0 END`),
        asc(tasks.dueDate),
        desc(tasks.createdAt),
      );
    return rows.map(toRow);
  });
}

export type MyTasksFilter = "overdue" | "today" | "this_week" | "later" | "no_due_date" | "completed" | "all";

export async function listMyTasks(firmId: string, userId: string, filter: MyTasksFilter = "all"): Promise<TaskRow[]> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const weekEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const openStatuses = [eq(tasks.status, "pending"), eq(tasks.status, "in_progress")];

    const where = (() => {
      switch (filter) {
        case "overdue":
          return and(eq(tasks.assigneeUserId, userId), or(...openStatuses), isNotNull(tasks.dueDate), lt(tasks.dueDate, today));
        case "today":
          return and(eq(tasks.assigneeUserId, userId), or(...openStatuses), eq(tasks.dueDate, today));
        case "this_week":
          return and(eq(tasks.assigneeUserId, userId), or(...openStatuses), isNotNull(tasks.dueDate),
            gte(tasks.dueDate, today), lte(tasks.dueDate, weekEnd));
        case "later":
          return and(eq(tasks.assigneeUserId, userId), or(...openStatuses), isNotNull(tasks.dueDate),
            dsql`${tasks.dueDate} > ${weekEnd}::date`);
        case "no_due_date":
          return and(eq(tasks.assigneeUserId, userId), or(...openStatuses), isNull(tasks.dueDate));
        case "completed": {
          const sevenAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
          return and(eq(tasks.assigneeUserId, userId), eq(tasks.status, "completed"),
            dsql`${tasks.completedAt} > ${sevenAgo}`);
        }
        case "all":
        default:
          return and(eq(tasks.assigneeUserId, userId), not(eq(tasks.status, "cancelled")));
      }
    })();

    const rows = await tx.select(baseSelect)
      .from(tasks)
      .leftJoin(users, eq(users.id, tasks.assigneeUserId))
      .where(where)
      .orderBy(asc(tasks.dueDate), desc(tasks.createdAt))
      .limit(500);
    return rows.map(toRow);
  });
}

export async function countMyOverdue(firmId: string, userId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` }).from(tasks).where(and(
      eq(tasks.assigneeUserId, userId),
      or(eq(tasks.status, "pending"), eq(tasks.status, "in_progress")),
      isNotNull(tasks.dueDate),
      lt(tasks.dueDate, today),
    ));
    return r?.n ?? 0;
  });
}

export async function countMyToday(firmId: string, userId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` }).from(tasks).where(and(
      eq(tasks.assigneeUserId, userId),
      or(eq(tasks.status, "pending"), eq(tasks.status, "in_progress")),
      eq(tasks.dueDate, today),
    ));
    return r?.n ?? 0;
  });
}

export type TaskCreateInput = {
  entityType?: string | null;
  entityId?: string | null;
  title: string;
  description?: string | null;
  assigneeUserId?: string | null;
  dueDate?: string | null;
  priority?: "low" | "medium" | "high" | "urgent";
};

export async function createTask(firmId: string, createdByUserId: string, input: TaskCreateInput) {
  if (!input.title.trim()) return { ok: false as const, error: "empty_title" as const };
  if (input.title.length > 200) return { ok: false as const, error: "title_too_long" as const };
  // Pair invariant: both null or both set.
  if ((input.entityType == null) !== (input.entityId == null)) {
    return { ok: false as const, error: "entity_pair_mismatch" as const };
  }
  if (input.entityType && input.entityId) {
    const gate = await requireEntity(firmId, input.entityType, input.entityId);
    if (!gate.ok) return { ok: false as const, error: gate.error };
  }
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(tasks).values({
      firmId,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      assigneeUserId: input.assigneeUserId ?? null,
      createdByUserId,
      dueDate: input.dueDate ?? null,
      priority: input.priority ?? "medium",
    }).returning({ id: tasks.id });
    await tx.insert(events).values({
      firmId, name: "task.created",
      subjectType: "task", subjectId: row!.id, actorUserId: createdByUserId,
      payload: { title: input.title, entityType: input.entityType, entityId: input.entityId },
    });
    return { ok: true as const, id: row!.id };
  });
}

export async function updateTask(firmId: string, taskId: string, patch: Partial<TaskCreateInput>) {
  return withFirm(firmId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.title != null) set.title = patch.title.trim();
    if ("description" in patch) set.description = patch.description?.trim() || null;
    if ("assigneeUserId" in patch) set.assigneeUserId = patch.assigneeUserId ?? null;
    if ("dueDate" in patch) set.dueDate = patch.dueDate ?? null;
    if (patch.priority) set.priority = patch.priority;
    const res = await tx.update(tasks).set(set).where(eq(tasks.id, taskId)).returning({ id: tasks.id });
    return res.length > 0;
  });
}

export async function completeTask(firmId: string, taskId: string, byUserId: string) {
  return withFirm(firmId, async (tx) => {
    const res = await tx.update(tasks).set({
      status: "completed", completedAt: new Date(), completedByUserId: byUserId, updatedAt: new Date(),
    }).where(eq(tasks.id, taskId)).returning({ id: tasks.id });
    if (res.length > 0) {
      await tx.insert(events).values({
        firmId, name: "task.completed", subjectType: "task", subjectId: taskId, actorUserId: byUserId,
      });
    }
    return res.length > 0;
  });
}

export async function reassignTask(firmId: string, taskId: string, newAssigneeUserId: string | null, byUserId: string) {
  return withFirm(firmId, async (tx) => {
    const res = await tx.update(tasks).set({
      assigneeUserId: newAssigneeUserId, updatedAt: new Date(),
    }).where(eq(tasks.id, taskId)).returning({ id: tasks.id });
    if (res.length > 0) {
      await tx.insert(events).values({
        firmId, name: "task.reassigned", subjectType: "task", subjectId: taskId, actorUserId: byUserId,
        payload: { to: newAssigneeUserId },
      });
    }
    return res.length > 0;
  });
}

export async function cancelTask(firmId: string, taskId: string, byUserId: string) {
  return withFirm(firmId, async (tx) => {
    const res = await tx.update(tasks).set({
      status: "cancelled", updatedAt: new Date(),
    }).where(eq(tasks.id, taskId)).returning({ id: tasks.id });
    if (res.length > 0) {
      await tx.insert(events).values({
        firmId, name: "task.cancelled", subjectType: "task", subjectId: taskId, actorUserId: byUserId,
      });
    }
    return res.length > 0;
  });
}

export async function bulkUpdateStatus(
  firmId: string,
  ids: string[],
  status: "pending" | "in_progress" | "completed" | "cancelled",
  byUserId: string,
): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const set: Record<string, unknown> = { status, updatedAt: new Date() };
    if (status === "completed") {
      set.completedAt = new Date();
      set.completedByUserId = byUserId;
    } else {
      set.completedAt = null;
      set.completedByUserId = null;
    }
    const res = await tx.update(tasks).set(set).where(inArray(tasks.id, ids)).returning({ id: tasks.id });
    if (res.length > 0) {
      await tx.insert(events).values(res.map((r) => ({
        firmId, name: `task.bulk_${status}`, subjectType: "task" as const, subjectId: r.id, actorUserId: byUserId,
      })));
    }
    return res.length;
  });
}
