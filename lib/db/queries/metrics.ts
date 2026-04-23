import { and, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  vendorMetrics, clientMetrics, projectMetrics, designerMetrics,
  vendors, clients, projects, users,
} from "@/lib/db/schema";
import {
  computeVendorMetrics, computeClientMetrics,
  computeProjectMetrics, computeDesignerMetrics,
} from "./metrics-compute";

/**
 * Refresh + get helpers for the four metrics tables. The actual compute
 * functions live in metrics-compute.ts to keep this file under the
 * 300-line cap. Refresh uses delete-then-insert rather than
 * onConflictDoUpdate because postgres.js + drizzle binary-protocol
 * serialisation sometimes trips on Date fields in the update set.
 */

export async function refreshVendorMetrics(firmId: string, vendorId: string): Promise<void> {
  await withFirm(firmId, async (tx) => {
    const row = await computeVendorMetrics(tx, vendorId);
    await tx.delete(vendorMetrics).where(
      and(eq(vendorMetrics.firmId, firmId), eq(vendorMetrics.vendorId, vendorId)),
    );
    await tx.insert(vendorMetrics).values({ firmId, vendorId, ...row });
  });
}

export async function refreshClientMetrics(firmId: string, clientId: string): Promise<void> {
  await withFirm(firmId, async (tx) => {
    const row = await computeClientMetrics(tx, clientId);
    await tx.delete(clientMetrics).where(
      and(eq(clientMetrics.firmId, firmId), eq(clientMetrics.clientId, clientId)),
    );
    await tx.insert(clientMetrics).values({ firmId, clientId, ...row });
  });
}

export async function refreshProjectMetrics(firmId: string, projectId: string): Promise<void> {
  await withFirm(firmId, async (tx) => {
    const row = await computeProjectMetrics(tx, projectId);
    await tx.delete(projectMetrics).where(
      and(eq(projectMetrics.firmId, firmId), eq(projectMetrics.projectId, projectId)),
    );
    await tx.insert(projectMetrics).values({ firmId, projectId, ...row });
  });
}

export async function refreshDesignerMetrics(firmId: string, userId: string): Promise<void> {
  await withFirm(firmId, async (tx) => {
    const row = await computeDesignerMetrics(tx, userId);
    await tx.delete(designerMetrics).where(
      and(eq(designerMetrics.firmId, firmId), eq(designerMetrics.userId, userId)),
    );
    await tx.insert(designerMetrics).values({ firmId, userId, ...row });
  });
}

// ─── Getters ─────────────────────────────────────────────────────────────

export async function getVendorMetrics(firmId: string, vendorId: string) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(vendorMetrics)
      .where(and(eq(vendorMetrics.firmId, firmId), eq(vendorMetrics.vendorId, vendorId)));
    return r ?? null;
  });
}
export async function getClientMetrics(firmId: string, clientId: string) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(clientMetrics)
      .where(and(eq(clientMetrics.firmId, firmId), eq(clientMetrics.clientId, clientId)));
    return r ?? null;
  });
}
export async function getProjectMetrics(firmId: string, projectId: string) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(projectMetrics)
      .where(and(eq(projectMetrics.firmId, firmId), eq(projectMetrics.projectId, projectId)));
    return r ?? null;
  });
}
export async function getDesignerMetrics(firmId: string, userId: string) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(designerMetrics)
      .where(and(eq(designerMetrics.firmId, firmId), eq(designerMetrics.userId, userId)));
    return r ?? null;
  });
}

// ─── Refresh-all ─────────────────────────────────────────────────────────

export async function refreshAllForFirm(firmId: string): Promise<{
  vendors: number; clients: number; projects: number; designers: number; errors: string[];
}> {
  const errors: string[] = [];
  const [vs, cs, ps, ds] = await withFirm(firmId, async (tx) => {
    const vs = await tx.select({ id: vendors.id }).from(vendors);
    const cs = await tx.select({ id: clients.id }).from(clients);
    const ps = await tx.select({ id: projects.id }).from(projects);
    const ds = await tx.select({ id: users.id }).from(users);
    return [vs, cs, ps, ds];
  });
  for (const v of vs) {
    try { await refreshVendorMetrics(firmId, v.id); }
    catch (e) {
      const msg = e instanceof Error ? (e.stack?.split("\n").slice(0, 3).join(" | ") ?? e.message) : String(e);
      errors.push(`vendor:${v.id}:${msg}`);
    }
  }
  for (const c of cs) { try { await refreshClientMetrics(firmId, c.id); } catch (e) { errors.push(`client:${c.id}:${(e as Error).message}`); } }
  for (const p of ps) { try { await refreshProjectMetrics(firmId, p.id); } catch (e) { errors.push(`project:${p.id}:${(e as Error).message}`); } }
  for (const d of ds) { try { await refreshDesignerMetrics(firmId, d.id); } catch (e) { errors.push(`designer:${d.id}:${(e as Error).message}`); } }
  return { vendors: vs.length, clients: cs.length, projects: ps.length, designers: ds.length, errors };
}
