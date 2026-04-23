import type { UserRole } from "@/lib/db/schema";
import { hasPermission, type Permission, type PermissionContext } from "@/lib/auth/permissions";

/**
 * Conditionally renders children if the current user has the permission.
 * Pure server/client component — no DB calls. Pass the role from the
 * session (layout loads it once).
 *
 *   <PermissionGate role={s.role} permission="QUOTE_APPROVE">
 *     <Button>Approve</Button>
 *   </PermissionGate>
 */
export function PermissionGate({
  role,
  userId,
  permission,
  context,
  children,
  fallback = null,
}: {
  role: UserRole;
  userId?: string;
  permission: Permission;
  context?: PermissionContext;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const allowed = hasPermission({ id: userId ?? "", role }, permission, context);
  return allowed ? <>{children}</> : <>{fallback}</>;
}
