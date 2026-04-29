/**
 * Slice 3F-A — folder queries. All firm-scoped via withFirm + event-sourced.
 *
 * Tree integrity:
 *   - parent must live in the same firm + same project (composite FK).
 *   - move/rename validate cycle prevention via recursive CTE.
 *   - delete only when folder is empty AND not system_default.
 */

import { and, eq, isNull, sql as dsql } from "drizzle-orm";
import { z } from "zod";
import { withFirm } from "@/lib/db/client";
import { documentFolders, documents, events } from "@/lib/db/schema";

export const FolderNameSchema = z.string().trim().min(1).max(100);

export async function listFolders(firmId: string, opts?: { projectId?: string | null }) {
  return withFirm(firmId, (tx) => {
    const filters = [
      opts?.projectId !== undefined
        ? opts.projectId === null
          ? isNull(documentFolders.projectId)
          : eq(documentFolders.projectId, opts.projectId)
        : undefined,
    ].filter(Boolean);
    return tx.select().from(documentFolders)
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(documentFolders.sortOrder, documentFolders.name);
  });
}

export type FolderTreeNode = {
  id: string;
  name: string;
  parentFolderId: string | null;
  sortOrder: number;
  systemDefault: boolean;
  children: FolderTreeNode[];
};

export async function getFolderTree(firmId: string, projectId?: string | null): Promise<FolderTreeNode[]> {
  const rows = await listFolders(firmId, { projectId });
  const map = new Map<string, FolderTreeNode>();
  const roots: FolderTreeNode[] = [];
  for (const r of rows) {
    map.set(r.id, {
      id: r.id, name: r.name, parentFolderId: r.parentFolderId,
      sortOrder: r.sortOrder, systemDefault: r.systemDefault, children: [],
    });
  }
  for (const node of map.values()) {
    if (node.parentFolderId && map.has(node.parentFolderId)) {
      map.get(node.parentFolderId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export async function createFolder(firmId: string, opts: {
  name: string;
  projectId?: string | null;
  parentFolderId?: string | null;
  description?: string | null;
  sortOrder?: number;
  systemDefault?: boolean;
  createdByUserId?: string | null;
}): Promise<{ id: string }> {
  const name = FolderNameSchema.parse(opts.name);
  return withFirm(firmId, async (tx) => {
    // If a parent is given, ensure same project scope.
    if (opts.parentFolderId) {
      const [p] = await tx.select().from(documentFolders).where(eq(documentFolders.id, opts.parentFolderId));
      if (!p) throw new Error("parent_folder_not_found");
      if ((p.projectId ?? null) !== (opts.projectId ?? null)) {
        throw new Error("parent_folder_project_mismatch");
      }
    }
    const [row] = await tx.insert(documentFolders).values({
      firmId,
      projectId: opts.projectId ?? null,
      parentFolderId: opts.parentFolderId ?? null,
      name,
      description: opts.description ?? null,
      sortOrder: opts.sortOrder ?? 0,
      systemDefault: opts.systemDefault ?? false,
      createdByUserId: opts.createdByUserId ?? null,
    }).returning({ id: documentFolders.id });
    await tx.insert(events).values({
      firmId, name: "document_folder.created",
      actorUserId: opts.createdByUserId ?? null,
      subjectType: "document_folder", subjectId: row!.id,
      payload: { name, projectId: opts.projectId ?? null, parentFolderId: opts.parentFolderId ?? null },
    });
    return { id: row!.id };
  });
}

export async function renameFolder(firmId: string, id: string, name: string, userId?: string | null) {
  const newName = FolderNameSchema.parse(name);
  return withFirm(firmId, async (tx) => {
    await tx.update(documentFolders)
      .set({ name: newName, updatedAt: new Date() })
      .where(eq(documentFolders.id, id));
    await tx.insert(events).values({
      firmId, name: "document_folder.renamed",
      actorUserId: userId ?? null,
      subjectType: "document_folder", subjectId: id,
      payload: { name: newName },
    });
  });
}

/**
 * Move a folder under a new parent. Validates:
 *   - destination is not the folder itself,
 *   - destination is not a descendant of the folder (cycle prevention),
 *   - destination shares the same project_id scope.
 */
export async function moveFolder(
  firmId: string,
  id: string,
  newParentId: string | null,
  userId?: string | null,
) {
  return withFirm(firmId, async (tx) => {
    if (newParentId === id) throw new Error("cycle_self");
    const [src] = await tx.select().from(documentFolders).where(eq(documentFolders.id, id));
    if (!src) throw new Error("folder_not_found");
    if (newParentId !== null) {
      const [dst] = await tx.select().from(documentFolders).where(eq(documentFolders.id, newParentId));
      if (!dst) throw new Error("destination_not_found");
      if ((dst.projectId ?? null) !== (src.projectId ?? null)) {
        throw new Error("destination_project_mismatch");
      }
      // Cycle: destination is a descendant of src.
      const descendants = await tx.execute(dsql`
        WITH RECURSIVE sub AS (
          SELECT id, parent_folder_id FROM document_folders
            WHERE firm_id = ${firmId} AND parent_folder_id = ${id}
          UNION ALL
          SELECT f.id, f.parent_folder_id FROM document_folders f
            JOIN sub ON f.parent_folder_id = sub.id
            WHERE f.firm_id = ${firmId}
        )
        SELECT id FROM sub WHERE id = ${newParentId}
      `) as unknown as Array<{ id: string }>;
      if (descendants.length > 0) throw new Error("cycle_descendant");
    }
    await tx.update(documentFolders)
      .set({ parentFolderId: newParentId, updatedAt: new Date() })
      .where(eq(documentFolders.id, id));
    await tx.insert(events).values({
      firmId, name: "document_folder.moved",
      actorUserId: userId ?? null,
      subjectType: "document_folder", subjectId: id,
      payload: { newParentId },
    });
  });
}

export async function deleteFolder(firmId: string, id: string, userId?: string | null) {
  return withFirm(firmId, async (tx) => {
    const [f] = await tx.select().from(documentFolders).where(eq(documentFolders.id, id));
    if (!f) throw new Error("folder_not_found");
    if (f.systemDefault) throw new Error("cannot_delete_system_default");
    const docRows = await tx.execute(dsql`
      SELECT count(*)::int AS n FROM documents WHERE folder_id = ${id}
    `) as unknown as Array<{ n: number }>;
    const kidRows = await tx.execute(dsql`
      SELECT count(*)::int AS n FROM document_folders WHERE parent_folder_id = ${id}
    `) as unknown as Array<{ n: number }>;
    const docs = docRows[0]?.n ?? 0;
    const kids = kidRows[0]?.n ?? 0;
    if (docs > 0 || kids > 0) throw new Error("folder_not_empty");
    await tx.delete(documentFolders).where(eq(documentFolders.id, id));
    await tx.insert(events).values({
      firmId, name: "document_folder.deleted",
      actorUserId: userId ?? null,
      subjectType: "document_folder", subjectId: id, payload: {},
    });
  });
}

export async function listFolderContents(firmId: string, folderId: string | null) {
  return withFirm(firmId, async (tx) => {
    const subfolders = await tx.select().from(documentFolders)
      .where(folderId === null ? isNull(documentFolders.parentFolderId) : eq(documentFolders.parentFolderId, folderId))
      .orderBy(documentFolders.sortOrder, documentFolders.name);
    const docs = await tx.select().from(documents)
      .where(folderId === null ? isNull(documents.folderId) : eq(documents.folderId, folderId));
    return { subfolders, documents: docs };
  });
}
