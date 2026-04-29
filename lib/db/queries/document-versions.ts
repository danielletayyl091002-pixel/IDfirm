/**
 * Slice 3F-A — document version queries. firm-scoped + event-sourced.
 *
 * Replace lifecycle:
 *   1. upload new file via storage layer
 *   2. generate thumbnail (image only — PDF deferred to 3F-B)
 *   3. insert document_versions row (version_number = max+1, is_current=true)
 *   4. flip prior current row to is_current=false
 *   5. update documents (current_version_id, thumbnail_url, mime_type,
 *      size_bytes, original_mime_type if NULL, storage_path)
 *   6. emit event 'document.version_replaced'
 *
 * Restore lifecycle:
 *   1. flip target version to is_current=true, all others false
 *   2. update documents.current_version_id + thumbnail/file_url
 *   3. emit event 'document.version_restored'
 */

import { and, desc, eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { documents, documentVersions, events } from "@/lib/db/schema";
import { uploadFile, generateThumbnail } from "@/lib/storage";

export async function listVersions(firmId: string, documentId: string) {
  return withFirm(firmId, (tx) =>
    tx.select().from(documentVersions)
      .where(eq(documentVersions.documentId, documentId))
      .orderBy(desc(documentVersions.versionNumber)),
  );
}

export async function getCurrentVersion(firmId: string, documentId: string) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(documentVersions)
      .where(and(eq(documentVersions.documentId, documentId), eq(documentVersions.isCurrent, true)));
    return r ?? null;
  });
}

export async function replaceDocument(firmId: string, opts: {
  documentId: string;
  buffer: Buffer;
  filename: string;
  mimeType: string;
  uploadedByUserId?: string | null;
  replacementReason?: string | null;
}): Promise<{ versionId: string; versionNumber: number }> {
  // Pre-tx: storage uploads (long-running, not transactional anyway).
  const upload = await uploadFile(firmId, opts.filename, opts.buffer, opts.mimeType);
  const thumb = await generateThumbnail(firmId, opts.buffer, opts.mimeType);

  return withFirm(firmId, async (tx) => {
    const [maxRow] = await tx.execute(dsql`
      SELECT COALESCE(MAX(version_number), 0)::int AS n
        FROM document_versions WHERE document_id = ${opts.documentId}
    `) as unknown as Array<{ n: number }>;
    const nextNumber = (maxRow?.n ?? 0) + 1;

    // Flip prior current → not current
    await tx.update(documentVersions)
      .set({ isCurrent: false })
      .where(and(eq(documentVersions.documentId, opts.documentId), eq(documentVersions.isCurrent, true)));

    const [v] = await tx.insert(documentVersions).values({
      firmId,
      documentId: opts.documentId,
      versionNumber: nextNumber,
      fileUrl: upload.url,
      thumbnailUrl: thumb,
      mimeType: opts.mimeType,
      fileSizeBytes: upload.sizeBytes,
      uploadedByUserId: opts.uploadedByUserId ?? null,
      replacementReason: opts.replacementReason ?? null,
      isCurrent: true,
    }).returning({ id: documentVersions.id });

    // Update documents — set new pointers; preserve original_* if already set.
    await tx.execute(dsql`
      UPDATE documents
         SET current_version_id      = ${v!.id},
             storage_path             = ${upload.url},
             mime_type                = ${opts.mimeType},
             size_bytes               = ${upload.sizeBytes},
             thumbnail_url            = ${thumb},
             original_mime_type       = COALESCE(original_mime_type, ${opts.mimeType}),
             original_file_size_bytes = COALESCE(original_file_size_bytes, ${upload.sizeBytes}),
             updated_at               = now()
       WHERE id = ${opts.documentId}
    `);

    await tx.insert(events).values({
      firmId, name: "document.version_replaced",
      actorUserId: opts.uploadedByUserId ?? null,
      subjectType: "document", subjectId: opts.documentId,
      payload: {
        versionId: v!.id,
        versionNumber: nextNumber,
        replacementReason: opts.replacementReason ?? null,
        sizeBytes: upload.sizeBytes,
      },
    });

    return { versionId: v!.id, versionNumber: nextNumber };
  });
}

export async function restoreVersion(firmId: string, opts: {
  documentId: string;
  versionId: string;
  userId?: string | null;
}): Promise<void> {
  return withFirm(firmId, async (tx) => {
    const [v] = await tx.select().from(documentVersions).where(eq(documentVersions.id, opts.versionId));
    if (!v || v.documentId !== opts.documentId) throw new Error("version_not_found");

    // Flip all → not current, then mark target current.
    await tx.update(documentVersions)
      .set({ isCurrent: false })
      .where(eq(documentVersions.documentId, opts.documentId));
    await tx.update(documentVersions)
      .set({ isCurrent: true })
      .where(eq(documentVersions.id, opts.versionId));

    await tx.update(documents).set({
      currentVersionId: opts.versionId,
      storagePath: v.fileUrl,
      mimeType: v.mimeType,
      sizeBytes: v.fileSizeBytes,
      thumbnailUrl: v.thumbnailUrl,
      updatedAt: new Date(),
    }).where(eq(documents.id, opts.documentId));

    await tx.insert(events).values({
      firmId, name: "document.version_restored",
      actorUserId: opts.userId ?? null,
      subjectType: "document", subjectId: opts.documentId,
      payload: { restoredVersionId: opts.versionId, restoredVersionNumber: v.versionNumber },
    });
  });
}
