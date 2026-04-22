import { asc, desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { projects, quotes, users, clients } from "@/lib/db/schema";

/**
 * Picker queries — basic-shape rows for dropdowns / selects on the
 * "new project" form. Kept out of projects.ts to honour the 300-line cap.
 */

/** List of accepted quotes — the set that can seed a new project. */
export async function listAcceptedQuotesWithoutProject(firmId: string) {
  return withFirm(firmId, async (tx) => {
    return tx.select({
      id: quotes.id,
      version: quotes.version,
      projectId: quotes.projectId,
      projectName: projects.name,
      totalCents: quotes.totalCents,
      status: quotes.status,
    }).from(quotes).innerJoin(projects, eq(projects.id, quotes.projectId))
      .where(eq(quotes.status, "accepted"))
      .orderBy(desc(quotes.createdAt))
      .limit(200);
  });
}

export async function listFirmUsersBasic(firmId: string) {
  return withFirm(firmId, async (tx) =>
    tx.select({ id: users.id, name: users.name, role: users.role }).from(users).orderBy(asc(users.name)));
}

export async function listClientsBasic(firmId: string) {
  return withFirm(firmId, async (tx) =>
    tx.select({ id: clients.id, name: clients.name }).from(clients).orderBy(asc(clients.name)));
}
