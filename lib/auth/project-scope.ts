import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { projects, clientTouchpoints } from "@/lib/db/schema";
import type { PermissionContext } from "./permissions";

/**
 * Project-scoped permission context resolver. Returns ownerId +
 * supervisorId for a project so callers (server actions, page guards)
 * can pass the right context to hasPermission for the
 * `designer_if_owner` and `supervisor_if_assigned` markers.
 *
 * Slice multi-role-audit (SS-C2): touchpoint server actions resolve the
 * project scope at the action boundary — when the touchpoint is
 * project-scoped, the supervisor of that project should pass the
 * TOUCHPOINT_MANAGE gate.
 */
export async function getProjectScope(
  firmId: string,
  projectId: string,
): Promise<Pick<PermissionContext, "projectId" | "ownerId" | "supervisorId">> {
  const [row] = await db.select({
    ownerUserId: projects.ownerUserId,
    siteSupervisorUserId: projects.siteSupervisorUserId,
  }).from(projects).where(eq(projects.id, projectId));
  return {
    projectId,
    ownerId: row?.ownerUserId ?? undefined,
    supervisorId: row?.siteSupervisorUserId ?? undefined,
  };
}

/**
 * Resolve the project scope for a touchpoint by id. If the touchpoint
 * isn't project-scoped, returns an empty context (no project markers fire).
 */
export async function getTouchpointProjectScope(
  firmId: string,
  touchpointId: string,
): Promise<PermissionContext> {
  const [row] = await db.select({ projectId: clientTouchpoints.projectId })
    .from(clientTouchpoints).where(eq(clientTouchpoints.id, touchpointId));
  if (!row?.projectId) return {};
  return getProjectScope(firmId, row.projectId);
}
