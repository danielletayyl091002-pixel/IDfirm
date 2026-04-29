/**
 * Storage selector. STORAGE_PROVIDER env var picks 'disk' (default) or
 * 'supabase'. All app code imports from here — never reach into disk.ts /
 * supabase.ts directly.
 *
 * Slice 3F-A — file UX foundation. Adds:
 *   uploadFile(firmId, key, buffer, mimeType): { url, size_bytes }
 *   generateThumbnail(firmId, sourceKey, mimeType): thumbnail URL or null
 *   getSignedUrlFor(firmId, key, ttl?): currently public URL + TODO
 *   deleteFile(firmId, key)
 *
 * Image thumbnails use sharp (256x256 max, webp, q80). PDF thumbnails
 * deferred — pdfjs-dist canvas backend is fragile on Windows; method
 * returns null for PDFs and the deferral is documented in 3F-A commit.
 */

import type { StorageProvider } from "./types";
import { diskStorage } from "./disk";
import { supabaseStorage } from "./supabase";

export function getStorage(): StorageProvider {
  const p = (process.env.STORAGE_PROVIDER ?? "disk").toLowerCase();
  if (p === "supabase") return supabaseStorage;
  return diskStorage;
}

export type { StorageProvider, UploadResult, SignedUrlResult } from "./types";

// ─── Slice 3F-A helpers ───────────────────────────────────────────────

export type FileUploadResult = { url: string; sizeBytes: number; sha256: string };

/**
 * Higher-level upload that returns a URL (storage_path under disk; signed
 * URL under supabase). The 3F-A queries store both: the opaque storage
 * path on the version row and the URL for serving.
 */
export async function uploadFile(
  firmId: string,
  filename: string,
  buffer: Buffer,
  mimeType: string,
): Promise<FileUploadResult> {
  const storage = getStorage();
  const r = await storage.uploadFile(firmId, buffer, mimeType, filename);
  return { url: r.storagePath, sizeBytes: r.sizeBytes, sha256: r.sha256 };
}

/**
 * Generate a 256x256 webp thumbnail (q80) for image uploads via sharp.
 * Returns the storage path of the thumbnail or null if the source mime is
 * not previewable (PDFs/other deferred to 3F-B / Phase 4).
 */
export async function generateThumbnail(
  firmId: string,
  sourceBuffer: Buffer,
  mimeType: string | null | undefined,
): Promise<string | null> {
  if (!mimeType) return null;
  const mt = mimeType.toLowerCase();
  if (mt.startsWith("image/")) {
    try {
      // Lazy import sharp to keep cold start light + isolate native binding errors.
      const sharpMod = await import("sharp");
      const sharp = sharpMod.default;
      const out = await sharp(sourceBuffer)
        .resize({ width: 256, height: 256, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
      const r = await getStorage().uploadFile(firmId, out, "image/webp", "thumb.webp");
      return r.storagePath;
    } catch (e) {
      console.warn("[generateThumbnail] sharp failed", (e as Error).message);
      return null;
    }
  }
  if (mt === "application/pdf") {
    // Deferred to 3F-B — pdfjs-dist canvas backend is fragile on Windows
    // and inside the test runner. Return null so the document renders with
    // a generic icon for now.
    return null;
  }
  return null;
}

/**
 * Phase-3 stub: return the disk-storage internal path. Phase 4 will swap in
 * Supabase signed URLs with cryptographic TTL. Logged so we don't forget.
 */
export async function getSignedUrlFor(firmId: string, storagePath: string, ttlSeconds = 300): Promise<string> {
  if (process.env.NODE_ENV !== "production" && process.env.STORAGE_TTL_TODO_LOGGED !== "1") {
    process.env.STORAGE_TTL_TODO_LOGGED = "1";
    console.warn("[storage] TODO Phase-4: replace getSignedUrlFor stub with cryptographic signed URL.");
  }
  const r = await getStorage().getSignedUrl(firmId, storagePath, ttlSeconds);
  return r?.url ?? `/api/documents/download?path=${encodeURIComponent(storagePath)}`;
}

export async function deleteFile(firmId: string, storagePath: string): Promise<boolean> {
  return getStorage().deleteFile(firmId, storagePath);
}
