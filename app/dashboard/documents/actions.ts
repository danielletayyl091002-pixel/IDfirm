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
