/**
 * Supabase Storage implementation — shape only. Exports the same
 * StorageProvider interface as lib/storage/disk.ts; activation requires
 * SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env and setting
 * STORAGE_PROVIDER=supabase. Phase 2 stub returns null / throws on all
 * methods so the verify script proves the *interface* is satisfied
 * without needing credentials.
 */

import type { StorageProvider } from "./types";

function notWired(): never {
  throw new Error("Supabase Storage not wired in Phase 2. Set STORAGE_PROVIDER=disk or configure SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY and extend lib/storage/supabase.ts.");
}

export const supabaseStorage: StorageProvider = {
  name: "supabase",
  async uploadFile()     { notWired(); },
  async getSignedUrl()   { notWired(); },
  async readFile()       { notWired(); },
  async deleteFile()     { notWired(); },
};
