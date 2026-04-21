/**
 * Phase 1 auth abstraction. Exactly one function: resolve the active
 * firm_id for the current request. In Phase 1 the session lives in a
 * signed dev cookie (see lib/auth/dev-login.ts). Phase 2 swap is a one-
 * function change to resolveCurrentFirmId() — replace with a call into
 * Supabase auth.jwt()'s firm_id claim — and a matching swap of the SQL
 * current_firm_id() body. No policy changes, no call-site changes.
 */

import { getDevSession } from "./dev-login";

export async function resolveCurrentFirmId(): Promise<string | null> {
  const session = await getDevSession();
  return session?.firmId ?? null;
}

export async function resolveCurrentSession() {
  return getDevSession();
}
