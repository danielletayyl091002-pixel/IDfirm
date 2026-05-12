import { and, asc, desc, eq, inArray, isNull, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  tasks, projects, documents, documentFolders,
} from "@/lib/db/schema";

/**
 * Slice multi-role-audit (DR-C1 / DR-H1) — Draftsperson Today section.
 *
 * Minimum surface for the role: drawings & specs across the projects
 * the draftsperson can see (firm_open visibility model — see
 * lib/auth/visibility-policy.md). Heuristic: tasks assigned to the user
 * with title containing 'drawing' or 'spec', plus active documents in
 * folders named 'drawings' / 'drawing' / 'specs' / 'spec' on each
 * visible project.
 *
 * Bigger workflows (drawing-spec linkage, approval, markup, dedicated
 * task type) are deferred — see MULTI-ROLE-AUDIT.md "Deferred
 * draftsperson workflows" appendix.
 */

export type DrawingsAndSpecsSection = {
  drawingTasks: Array<{
    id: string;
    title: string;
    dueDate: string | null;
    priority: string;
    projectId: string | null;
    projectName: string | null;
  }>;
  drawingDocsByProject: Array<{
    projectId: string;
    projectName: string;
    drawingDocsCount: number;
  }>;
};

type Tx = Parameters<Parameters<typeof withFirm>[1]>[0];

const DRAWING_TITLE_PATTERN = "%drawing%";
const SPEC_TITLE_PATTERN = "%spec%";
const DRAWING_FOLDER_PATTERNS = ["drawings", "drawing", "specs", "spec"];

export async function loadDrawingsAndSpecs(
  tx: Tx, userId: string, visibleIds: string[],
): Promise<DrawingsAndSpecsSection> {
  // 1. Tasks assigned to this user with 'drawing' or 'spec' in title.
  const taskRows = await tx.select({
    id: tasks.id,
    title: tasks.title,
    dueDate: tasks.dueDate,
    priority: tasks.priority,
    entityType: tasks.entityType,
    entityId: tasks.entityId,
  }).from(tasks).where(and(
    eq(tasks.assigneeUserId, userId),
    inArray(tasks.status, ["pending", "in_progress"]),
    dsql`(lower(${tasks.title}) LIKE ${DRAWING_TITLE_PATTERN}
       OR lower(${tasks.title}) LIKE ${SPEC_TITLE_PATTERN})`,
  )).orderBy(asc(tasks.dueDate)).limit(20);

  // Resolve project names for entityType='project' tasks.
  const projectIds = taskRows
    .filter((t) => t.entityType === "project" && t.entityId)
    .map((t) => t.entityId as string);
  const projectNameMap = new Map<string, string>();
  if (projectIds.length > 0) {
    const namedRows = await tx.select({ id: projects.id, name: projects.name })
      .from(projects).where(inArray(projects.id, Array.from(new Set(projectIds))));
    for (const r of namedRows) projectNameMap.set(r.id, r.name);
  }

  const drawingTasks = taskRows.map((t) => ({
    id: t.id,
    title: t.title,
    dueDate: t.dueDate,
    priority: t.priority,
    projectId: t.entityType === "project" ? t.entityId : null,
    projectName: t.entityType === "project" && t.entityId
      ? projectNameMap.get(t.entityId) ?? null
      : null,
  }));

  // 2. Drawing-folder document counts per visible project.
  if (visibleIds.length === 0) {
    return { drawingTasks, drawingDocsByProject: [] };
  }
  const folderRows = await tx.select({
    projectId: documentFolders.projectId,
    folderId: documentFolders.id,
  }).from(documentFolders).where(and(
    inArray(documentFolders.projectId, visibleIds),
    inArray(dsql`lower(${documentFolders.name})`, DRAWING_FOLDER_PATTERNS),
  ));

  const folderIds = folderRows.map((r) => r.folderId);
  const docCountByProject = new Map<string, number>();
  if (folderIds.length > 0) {
    const docRows = await tx.select({
      projectId: documents.associatedProjectId,
      count: dsql<number>`count(*)::int`,
    }).from(documents).where(and(
      inArray(documents.folderId, folderIds),
      isNull(documents.deletedAt),
    )).groupBy(documents.associatedProjectId);
    for (const r of docRows) {
      if (r.projectId) docCountByProject.set(r.projectId, r.count);
    }
  }

  const projectNameByIdRows = await tx.select({ id: projects.id, name: projects.name })
    .from(projects).where(inArray(projects.id, visibleIds));
  const projectNameByVisibleId = new Map(projectNameByIdRows.map((r) => [r.id, r.name]));

  const drawingDocsByProject = visibleIds
    .map((pid) => ({
      projectId: pid,
      projectName: projectNameByVisibleId.get(pid) ?? "Project",
      drawingDocsCount: docCountByProject.get(pid) ?? 0,
    }))
    .filter((p) => p.drawingDocsCount > 0)
    .sort((a, b) => b.drawingDocsCount - a.drawingDocsCount)
    .slice(0, 10);

  return { drawingTasks, drawingDocsByProject };
}
