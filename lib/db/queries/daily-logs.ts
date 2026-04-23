import { and, desc, eq, gte, lte, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { projectDailyLogs, users } from "@/lib/db/schema";

/**
 * Daily project logs. Unique per (project, date) — upsert pattern creates
 * today's log or updates the existing one. Edit window: same day by any
 * user, prior-day logs editable only within 24h of creation (checked at
 * the query layer, mirrored in the UI).
 */

export type DailyLogRow = {
  id: string;
  projectId: string;
  logDate: string;
  authorUserId: string | null;
  authorName: string | null;
  weather: string | null;
  workersOnSite: number | null;
  tradesPresent: string[];
  workDescription: string;
  issues: string | null;
  photos: string[]; // array of document_ids
  hoursWorked: string | null;
  createdAt: string;
  updatedAt: string;
};

export const EDIT_WINDOW_HOURS = 24;

export async function listLogsForProject(firmId: string, projectId: string, limit = 100): Promise<DailyLogRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      id: projectDailyLogs.id,
      projectId: projectDailyLogs.projectId,
      logDate: projectDailyLogs.logDate,
      authorUserId: projectDailyLogs.authorUserId,
      authorName: users.name,
      weather: projectDailyLogs.weather,
      workersOnSite: projectDailyLogs.workersOnSite,
      tradesPresent: projectDailyLogs.tradesPresent,
      workDescription: projectDailyLogs.workDescription,
      issues: projectDailyLogs.issues,
      photos: projectDailyLogs.photos,
      hoursWorked: projectDailyLogs.hoursWorked,
      createdAt: projectDailyLogs.createdAt,
      updatedAt: projectDailyLogs.updatedAt,
    }).from(projectDailyLogs)
      .leftJoin(users, eq(users.id, projectDailyLogs.authorUserId))
      .where(eq(projectDailyLogs.projectId, projectId))
      .orderBy(desc(projectDailyLogs.logDate))
      .limit(limit);

    return rows.map((r) => ({
      ...r,
      photos: Array.isArray(r.photos) ? (r.photos as string[]) : [],
      tradesPresent: r.tradesPresent ?? [],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  });
}

export async function listLogsByDateRange(firmId: string, fromDate: string, toDate: string) {
  return withFirm(firmId, async (tx) =>
    tx.select().from(projectDailyLogs).where(and(
      gte(projectDailyLogs.logDate, fromDate),
      lte(projectDailyLogs.logDate, toDate),
    )).orderBy(desc(projectDailyLogs.logDate)),
  );
}

export type DailyLogUpsert = {
  projectId: string;
  logDate: string; // YYYY-MM-DD
  weather?: string | null;
  workersOnSite?: number | null;
  tradesPresent?: string[];
  workDescription: string;
  issues?: string | null;
  photos?: string[];
  hoursWorked?: string | null;
};

export async function upsertDailyLog(
  firmId: string, authorUserId: string, input: DailyLogUpsert,
): Promise<{ ok: true; id: string; created: boolean } | { ok: false; error: "empty_description" | "edit_window_closed" }> {
  if (!input.workDescription.trim()) return { ok: false, error: "empty_description" };

  return withFirm(firmId, async (tx) => {
    // Find existing by (project, date).
    const [existing] = await tx.select().from(projectDailyLogs).where(and(
      eq(projectDailyLogs.projectId, input.projectId),
      eq(projectDailyLogs.logDate, input.logDate),
    )).limit(1);

    if (existing) {
      // Edit window: within 24h of creation, anyone in the firm can edit.
      const ageHours = (Date.now() - existing.createdAt.getTime()) / 3_600_000;
      if (ageHours > EDIT_WINDOW_HOURS) {
        return { ok: false as const, error: "edit_window_closed" as const };
      }
      await tx.update(projectDailyLogs).set({
        weather: input.weather ?? null,
        workersOnSite: input.workersOnSite ?? null,
        tradesPresent: input.tradesPresent ?? [],
        workDescription: input.workDescription.trim(),
        issues: input.issues?.trim() || null,
        photos: input.photos ?? [],
        hoursWorked: input.hoursWorked ?? null,
        updatedAt: new Date(),
      }).where(eq(projectDailyLogs.id, existing.id));
      return { ok: true as const, id: existing.id, created: false };
    }

    const [row] = await tx.insert(projectDailyLogs).values({
      firmId,
      projectId: input.projectId,
      logDate: input.logDate,
      authorUserId,
      weather: input.weather ?? null,
      workersOnSite: input.workersOnSite ?? null,
      tradesPresent: input.tradesPresent ?? [],
      workDescription: input.workDescription.trim(),
      issues: input.issues?.trim() || null,
      photos: input.photos ?? [],
      hoursWorked: input.hoursWorked ?? null,
    }).returning({ id: projectDailyLogs.id });
    return { ok: true as const, id: row!.id, created: true };
  });
}

export async function countLogsForProject(firmId: string, projectId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(projectDailyLogs).where(eq(projectDailyLogs.projectId, projectId));
    return r?.n ?? 0;
  });
}
