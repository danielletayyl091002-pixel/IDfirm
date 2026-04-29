/**
 * Slice 3F-A — upload + move + display name queries.
 * Permission gating happens in the server action wrappers; these are
 * thin atomic + event-sourced helpers that can be called from server
 * actions, scripts, and verify scripts alike.
 */

import { eq } from "drizzle-orm";
import { z } from "zod";
import { withFirm } from "@/lib/db/client";
import { documents, documentVersions, events, firms } from "@/lib/db/schema";
import { uploadFile, generateThumbnail } from "@/lib/storage";
import { randomUUID } from "node:crypto";

export const DisplayNameSchema = z.string().trim().min(1).max(255);

export type SingleUploadInput = {
  filename: string;
  buffer: Buffer;
  mimeType: string;
  folderId?: string | null;
  associatedProjectId?: string | null;
  uploadSessionId?: string | null;
  uploadedByUserId?: string | null;
  displayName?: string | null;
  sourceChannel?: "upload" | "email" | "whatsapp";
};

export type SingleUploadResult = { ok: true; id: string } | { ok: false; error: string };

async function getFirmLimits(firmId: string): Promise<{ maxFileSizeMb: number; allowedFileTypes: string[] }> {
  return withFirm(firmId, async (tx) => {
    const [f] = await tx.select({
      maxFileSizeMb: firms.maxFileSizeMb,
      allowedFileTypes: firms.allowedFileTypes,
    }).from(firms).where(eq(firms.id, firmId));
    return {
      maxFileSizeMb: f?.maxFileSizeMb ?? 25,
      allowedFileTypes: f?.allowedFileTypes ?? [],
    };
  });
}

function extOf(filename: string): string {
  const i = filename.lastIndexOf(".");
  return i >= 0 ? filename.slice(i + 1).toLowerCase() : "";
}

export async function uploadDocument(firmId: string, input: SingleUploadInput): Promise<SingleUploadResult> {
  const limits = await getFirmLimits(firmId);
  const sizeMb = input.buffer.length / (1024 * 1024);
  if (sizeMb > limits.maxFileSizeMb) {
    return { ok: false, error: `file_too_large:${sizeMb.toFixed(2)}mb_limit_${limits.maxFileSizeMb}mb` };
  }
  const ext = extOf(input.filename);
  if (!limits.allowedFileTypes.includes(ext)) {
    return { ok: false, error: `mime_not_allowed:${ext || "no_ext"}` };
  }

  // Storage upload + thumbnail outside DB tx.
  const up = await uploadFile(firmId, input.filename, input.buffer, input.mimeType);
  const thumb = await generateThumbnail(firmId, input.buffer, input.mimeType);

  return withFirm(firmId, async (tx) => {
    const [doc] = await tx.insert(documents).values({
      firmId,
      sourceChannel: input.sourceChannel ?? "upload",
      storagePath: up.url,
      mimeType: input.mimeType,
      sizeBytes: up.sizeBytes,
      sha256: up.sha256,
      originalFilename: input.filename,
      classifierResult: { doc_type: "unknown" },
      extractedData: {},
      extractedDataSource: "manual",
      routingStatus: input.associatedProjectId ? "routed" : "pending",
      routedTo: input.associatedProjectId ? [{ kind: "project", id: input.associatedProjectId }] : [],
      associatedProjectId: input.associatedProjectId ?? null,
      folderId: input.folderId ?? null,
      uploadSessionId: input.uploadSessionId ?? null,
      displayName: input.displayName ?? null,
      thumbnailUrl: thumb,
      originalMimeType: input.mimeType,
      originalFileSizeBytes: up.sizeBytes,
    }).returning({ id: documents.id });

    const [v] = await tx.insert(documentVersions).values({
      firmId,
      documentId: doc!.id,
      versionNumber: 1,
      fileUrl: up.url,
      thumbnailUrl: thumb,
      mimeType: input.mimeType,
      fileSizeBytes: up.sizeBytes,
      uploadedByUserId: input.uploadedByUserId ?? null,
      isCurrent: true,
    }).returning({ id: documentVersions.id });

    await tx.update(documents)
      .set({ currentVersionId: v!.id })
      .where(eq(documents.id, doc!.id));

    await tx.insert(events).values({
      firmId, name: "document.uploaded",
      actorUserId: input.uploadedByUserId ?? null,
      subjectType: "document", subjectId: doc!.id,
      payload: {
        size: up.sizeBytes, mime: input.mimeType,
        folderId: input.folderId ?? null,
        uploadSessionId: input.uploadSessionId ?? null,
      },
    });
    return { ok: true, id: doc!.id };
  });
}

export type BulkUploadResult = {
  uploadSessionId: string;
  successes: Array<{ filename: string; id: string }>;
  failures: Array<{ filename: string; error: string }>;
};

/**
 * Bulk upload — per-file errors do not fail the batch. All files share the
 * same upload_session_id.
 */
export async function bulkUploadDocuments(firmId: string, opts: {
  files: Array<Omit<SingleUploadInput, "uploadSessionId">>;
  uploadSessionId?: string;
}): Promise<BulkUploadResult> {
  const sessionId = opts.uploadSessionId ?? randomUUID();
  const successes: BulkUploadResult["successes"] = [];
  const failures: BulkUploadResult["failures"] = [];
  for (const f of opts.files) {
    const r = await uploadDocument(firmId, { ...f, uploadSessionId: sessionId });
    if (r.ok) successes.push({ filename: f.filename, id: r.id });
    else failures.push({ filename: f.filename, error: r.error });
  }
  return { uploadSessionId: sessionId, successes, failures };
}

export async function moveDocument(firmId: string, opts: {
  documentId: string;
  folderId: string | null;
  userId?: string | null;
}) {
  return withFirm(firmId, async (tx) => {
    await tx.update(documents)
      .set({ folderId: opts.folderId, updatedAt: new Date() })
      .where(eq(documents.id, opts.documentId));
    await tx.insert(events).values({
      firmId, name: "document.moved",
      actorUserId: opts.userId ?? null,
      subjectType: "document", subjectId: opts.documentId,
      payload: { folderId: opts.folderId },
    });
  });
}

export async function updateDocumentDisplayName(firmId: string, opts: {
  documentId: string;
  displayName: string | null;
  userId?: string | null;
}) {
  const v = opts.displayName === null ? null : DisplayNameSchema.parse(opts.displayName);
  return withFirm(firmId, async (tx) => {
    await tx.update(documents)
      .set({ displayName: v, updatedAt: new Date() })
      .where(eq(documents.id, opts.documentId));
    await tx.insert(events).values({
      firmId, name: "document.display_name_updated",
      actorUserId: opts.userId ?? null,
      subjectType: "document", subjectId: opts.documentId,
      payload: { displayName: v },
    });
  });
}

/**
 * Convenience: returns a fallback name for a document — display_name when
 * set, otherwise original_filename. Pure helper.
 */
export function documentDisplayLabel(d: { displayName: string | null; originalFilename: string | null }): string {
  return d.displayName ?? d.originalFilename ?? "Untitled";
}

