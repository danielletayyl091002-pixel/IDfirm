import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { StorageProvider, UploadResult, SignedUrlResult } from "./types";

const ROOT = resolve(process.cwd(), "storage", "firm-documents");

function firmDir(firmId: string): string {
  // Strict UUID guard — storage_path is a concatenation; never interpolate untrusted input.
  if (!/^[0-9a-f-]{36}$/i.test(firmId)) throw new Error(`disk storage: invalid firmId ${firmId}`);
  return join(ROOT, firmId);
}

function assertWithinRoot(abs: string): void {
  const r = resolve(abs);
  if (!r.startsWith(ROOT)) throw new Error("disk storage: path traversal blocked");
}

export const diskStorage: StorageProvider = {
  name: "disk",

  async uploadFile(firmId, buffer, _mimeType, filename) {
    const dir = firmDir(firmId);
    const sub = randomUUID();
    const subDir = join(dir, sub);
    await mkdir(subDir, { recursive: true });
    // Sanitize filename: keep only basename + strip anything outside [A-Za-z0-9._-].
    const safe = filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "file";
    const full = join(subDir, safe);
    assertWithinRoot(full);
    await writeFile(full, buffer);
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    return {
      storagePath: join(firmId, sub, safe).replace(/\\/g, "/"),
      sha256,
      sizeBytes: buffer.length,
    };
  },

  async getSignedUrl(firmId, storagePath, ttlSeconds = 300) {
    // Dev-only stub: return an /api/documents/[id]/download URL. The route
    // checks session + firm match, so this is safe for local use. Phase 3
    // Supabase Storage returns real signed URLs with cryptographic TTL.
    const full = join(ROOT, storagePath);
    assertWithinRoot(full);
    try { await stat(full); } catch { return null; }
    const [pathFirmId] = storagePath.split("/");
    if (pathFirmId !== firmId) return null;
    // Caller should prefer readFile+buffer for proxying; signed URL is a
    // pointer to the in-app download route.
    return {
      url: `/api/documents/download?path=${encodeURIComponent(storagePath)}`,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
    } satisfies SignedUrlResult;
  },

  async readFile(firmId, storagePath) {
    const [pathFirmId] = storagePath.split("/");
    if (pathFirmId !== firmId) return null;
    const full = join(ROOT, storagePath);
    assertWithinRoot(full);
    try { return await readFile(full); } catch { return null; }
  },

  async deleteFile(firmId, storagePath) {
    const [pathFirmId] = storagePath.split("/");
    if (pathFirmId !== firmId) return false;
    const full = join(ROOT, storagePath);
    assertWithinRoot(full);
    try { await unlink(full); return true; } catch { return false; }
  },
};

export function _uploadResultTypeCheck(r: UploadResult): UploadResult { return r; }
