import { getDevSession } from "@/lib/auth/dev-login";
import { db } from "@/lib/db/client";
import { users, type UserRole } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import {
  hasPermission, requirePermission, PermissionError,
  type Permission, type PermissionContext, type PermissionUser,
} from "./permissions";

/**
 * Server-side permission helpers. Fetches the session + hydrates the role
 * from users table (role may have been updated after the session token was
 * issued; always re-fetch for authoritative check).
 *
 * Typical usage inside a server action:
 *
 *   export async function approveQuoteAction(quoteId: string) {
 *     const s = await sessionWithRole();
 *     requirePermission(s, "QUOTE_APPROVE");
 *     // ...
 *   }
 */

export type SessionWithRole = PermissionUser & {
  firmId: string;
  name: string;
  firmName: string;
};

export async function sessionWithRole(): Promise<SessionWithRole> {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  const [row] = await db.select({ role: users.role, isActive: users.isActive })
    .from(users).where(eq(users.id, s.userId));
  if (!row) throw new Error("Session user not found");
  return {
    id: s.userId, firmId: s.firmId, name: s.name, firmName: s.firmName,
    role: row.role as UserRole, isActive: row.isActive,
  };
}

/** Returns a typed result instead of throwing — use when the server action
 * return value surfaces permission errors to the UI as a toast. */
export type ActionResult<T> =
  | (T & { ok: true })
  | { ok: false; error: "permission_denied" | "not_authenticated" | string; permission?: Permission; message?: string };

export async function withPermission<T>(
  permission: Permission,
  context: PermissionContext,
  fn: (s: SessionWithRole) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const s = await sessionWithRole();
    requirePermission(s, permission, context);
    const r = await fn(s);
    return { ok: true, ...r } as ActionResult<T>;
  } catch (e) {
    if (e instanceof PermissionError) {
      return { ok: false, error: "permission_denied", permission: e.permission,
        message: `Your role (${e.role}) cannot ${permission}. Ask a senior designer or owner.` };
    }
    if (e instanceof Error && e.message === "Not authenticated") {
      return { ok: false, error: "not_authenticated" };
    }
    throw e;
  }
}

export { hasPermission, PermissionError };
export type { Permission, PermissionContext };
