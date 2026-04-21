/**
 * Storage selector. STORAGE_PROVIDER env var picks 'disk' (default) or
 * 'supabase'. All app code imports from here — never reach into disk.ts /
 * supabase.ts directly.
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
