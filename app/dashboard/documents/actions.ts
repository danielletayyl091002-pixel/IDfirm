"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import {
  DocumentUploadSchema, DocumentExtractedDataSchema, DocumentRoutingSchema,
  ALLOWED_ASSOCIATIONS,
} from "@/lib/validation/document";
import {
  uploadDocument, updateExtractedData, routeDocument, softDeleteDocument,
  softDeleteDocumentsBulk, bulkRouteDocumentsToProject,
} from "@/lib/db/queries/documents";
import {
  createFolder as qCreateFolder, renameFolder as qRenameFolder,
  moveFolder as qMoveFolder, deleteFolder as qDeleteFolder,
} from "@/lib/db/queries/document-folders";
import {
  replaceDocument as qReplaceDocument, restoreVersion as qRestoreVersion,
} from "@/lib/db/queries/document-versions";
import {
  bulkUploadDocuments as qBulkUploadDocuments,
  moveDocument as qMoveDocument,
  updateDocumentDisplayName as qUpdateDisplayName,
} from "@/lib/db/queries/document-uploads";
import { requirePermission } from "@/lib/auth/permissions";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { getProjectScope } from "@/lib/auth/project-scope";
import { db } from "@/lib/db/client";
import { documents } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { parseBulkIds, type BulkActionRes } from "@/lib/validation/bulk";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

export async function uploadDocumentAction(formData: FormData) {
  const s = await session();
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false as const, error: "no_file" };
  if (file.size > 10 * 1024 * 1024) return { ok: false as const, error: "file_too_large" };

  const rawInput = JSON.parse(String(formData.get("input") ?? "{}"));
  const parsed = DocumentUploadSchema.safeParse({
    ...rawInput,
    originalFilename: file.name,
    mimeType: file.type || "application/octet-stream",
    sizeBytes: file.size,
  });
  if (!parsed.success) return { ok: false as const, error: "validation", issues: parsed.error.issues };

  // Enforce allowed-associations-per-doc-type gating.
  const allowed = ALLOWED_ASSOCIATIONS[parsed.data.docType];
  if (!allowed.includes(parsed.data.association.kind)) {
    return { ok: false as const, error: `association_not_allowed_for_${parsed.data.docType}` };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const res = await uploadDocument(s.firmId, { input: parsed.data, buffer });
  revalidatePath("/dashboard/documents");
  return { ok: true as const, id: res.id };
}

export async function updateExtractedDataAction(id: string, raw: unknown) {
  const s = await session();
  z.string().uuid().parse(id);
  const data = DocumentExtractedDataSchema.parse(raw);
  await updateExtractedData(s.firmId, id, data);
  revalidatePath(`/dashboard/documents/${id}`);
  return { ok: true as const };
}

export async function routeDocumentAction(id: string, raw: unknown) {
  const s = await session();
  z.string().uuid().parse(id);
  const routing = DocumentRoutingSchema.parse(raw);
  await routeDocument(s.firmId, id, routing);
  revalidatePath(`/dashboard/documents/${id}`);
  revalidatePath("/dashboard/documents");
  return { ok: true as const };
}

export async function softDeleteDocumentAction(id: string) {
  const s = await session();
  z.string().uuid().parse(id);
  await softDeleteDocument(s.firmId, id, s.userId);
  revalidatePath("/dashboard/documents");
  return { ok: true as const };
}

export async function bulkSoftDeleteDocumentsAction(ids: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  const affected = await softDeleteDocumentsBulk(s.firmId, parsed.ids, s.userId);
  revalidatePath("/dashboard/documents");
  return { ok: true as const, affected };
}

export async function bulkRouteDocumentsAction(ids: unknown, projectId: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  const pid = z.string().uuid().parse(projectId);
  const affected = await bulkRouteDocumentsToProject(s.firmId, parsed.ids, pid);
  revalidatePath("/dashboard/documents");
  return { ok: true as const, affected };
}

// ─── Slice 3F-A — folder + version + bulk upload + display name ──────

const FolderInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  projectId: z.string().uuid().nullable().optional(),
  parentFolderId: z.string().uuid().nullable().optional(),
  description: z.string().max(2000).nullable().optional(),
});

export async function createFolderAction(raw: unknown) {
  const s = await sessionWithRole();
  requirePermission(s, "DOCUMENT_FOLDER_MANAGE");
  const input = FolderInputSchema.parse(raw);
  const r = await qCreateFolder(s.firmId, {
    name: input.name,
    projectId: input.projectId ?? null,
    parentFolderId: input.parentFolderId ?? null,
    description: input.description ?? null,
    createdByUserId: s.id,
  });
  revalidatePath("/dashboard/documents");
  return { ok: true as const, id: r.id };
}

export async function renameFolderAction(id: unknown, name: unknown) {
  const s = await sessionWithRole();
  requirePermission(s, "DOCUMENT_FOLDER_MANAGE");
  const fid = z.string().uuid().parse(id);
  const newName = z.string().trim().min(1).max(100).parse(name);
  await qRenameFolder(s.firmId, fid, newName, s.id);
  revalidatePath("/dashboard/documents");
  return { ok: true as const };
}

export async function moveFolderAction(id: unknown, newParentId: unknown) {
  const s = await sessionWithRole();
  requirePermission(s, "DOCUMENT_FOLDER_MANAGE");
  const fid = z.string().uuid().parse(id);
  const np = newParentId === null || newParentId === undefined
    ? null
    : z.string().uuid().parse(newParentId);
  await qMoveFolder(s.firmId, fid, np, s.id);
  revalidatePath("/dashboard/documents");
  return { ok: true as const };
}

export async function deleteFolderAction(id: unknown) {
  const s = await sessionWithRole();
  requirePermission(s, "DOCUMENT_FOLDER_MANAGE");
  const fid = z.string().uuid().parse(id);
  await qDeleteFolder(s.firmId, fid, s.id);
  revalidatePath("/dashboard/documents");
  return { ok: true as const };
}

async function getDocumentOwnerProjectId(firmId: string, documentId: string): Promise<string | null> {
  const [r] = await db.select({ pid: documents.associatedProjectId })
    .from(documents).where(and(eq(documents.firmId, firmId), eq(documents.id, documentId)));
  return r?.pid ?? null;
}

export async function replaceDocumentAction(formData: FormData) {
  const s = await sessionWithRole();
  const documentId = z.string().uuid().parse(formData.get("documentId"));
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false as const, error: "no_file" };
  const replacementReason = (formData.get("replacementReason") as string | null) ?? null;
  // Slice multi-role-audit (SS-H2): resolve project scope so designer's
  // designer_if_owner and site_supervisor's supervisor_if_assigned
  // markers fire when the user is the owner / supervisor of the document's
  // associated project.
  const projectId = await getDocumentOwnerProjectId(s.firmId, documentId);
  const scope = projectId ? await getProjectScope(s.firmId, projectId) : {};
  requirePermission(s, "DOCUMENT_VERSION_REPLACE", scope);
  const buffer = Buffer.from(await file.arrayBuffer());
  const r = await qReplaceDocument(s.firmId, {
    documentId,
    buffer,
    filename: file.name,
    mimeType: file.type || "application/octet-stream",
    uploadedByUserId: s.id,
    replacementReason,
  });
  revalidatePath(`/dashboard/documents/${documentId}`);
  revalidatePath("/dashboard/documents");
  return { ok: true as const, ...r };
}

export async function restoreVersionAction(documentId: unknown, versionId: unknown) {
  const s = await sessionWithRole();
  requirePermission(s, "DOCUMENT_VERSION_RESTORE");
  const did = z.string().uuid().parse(documentId);
  const vid = z.string().uuid().parse(versionId);
  await qRestoreVersion(s.firmId, { documentId: did, versionId: vid, userId: s.id });
  revalidatePath(`/dashboard/documents/${did}`);
  return { ok: true as const };
}

export async function bulkUploadAction(formData: FormData) {
  const s = await sessionWithRole();
  // Permission: bulk upload is a documents-domain action gated via folder
  // manage as a coarse proxy in 3F-A; 3F-B will refine when UI lands.
  requirePermission(s, "DOCUMENT_FOLDER_MANAGE");
  const files = formData.getAll("file");
  if (files.length === 0) return { ok: false as const, error: "no_files" };
  const folderId = (formData.get("folderId") as string | null) ?? null;
  const projectId = (formData.get("projectId") as string | null) ?? null;
  const inputs = await Promise.all(files.map(async (f) => {
    if (!(f instanceof File)) throw new Error("invalid_file");
    return {
      filename: f.name,
      buffer: Buffer.from(await f.arrayBuffer()),
      mimeType: f.type || "application/octet-stream",
      folderId,
      associatedProjectId: projectId,
      uploadedByUserId: s.id,
    };
  }));
  const r = await qBulkUploadDocuments(s.firmId, { files: inputs });
  revalidatePath("/dashboard/documents");
  return { ok: true as const, ...r };
}

export async function moveDocumentAction(documentId: unknown, folderId: unknown) {
  const s = await sessionWithRole();
  requirePermission(s, "DOCUMENT_FOLDER_MANAGE");
  const did = z.string().uuid().parse(documentId);
  const fid = folderId === null || folderId === undefined ? null : z.string().uuid().parse(folderId);
  await qMoveDocument(s.firmId, { documentId: did, folderId: fid, userId: s.id });
  revalidatePath("/dashboard/documents");
  return { ok: true as const };
}

export async function updateDisplayNameAction(documentId: unknown, displayName: unknown) {
  const s = await sessionWithRole();
  requirePermission(s, "DOCUMENT_FOLDER_MANAGE");
  const did = z.string().uuid().parse(documentId);
  const dn = displayName === null || displayName === undefined
    ? null
    : z.string().trim().min(1).max(255).parse(displayName);
  await qUpdateDisplayName(s.firmId, { documentId: did, displayName: dn, userId: s.id });
  revalidatePath(`/dashboard/documents/${did}`);
  return { ok: true as const };
}
