/**
 * Shared helpers for verify-client-lifecycle-* scripts (slice 3H-A.2).
 */
import { sql as dsql, eq } from "drizzle-orm";
import { db, withFirm } from "@/lib/db/client";
import { clients, projects, users } from "@/lib/db/schema";

export const FIRM_A = "11111111-1111-1111-1111-111111111111";
export const FIRM_B = "22222222-2222-2222-2222-222222222222";

export type Check = (cond: unknown, msg: string) => void;

export function makeChecker(): { check: Check; failures: string[] } {
  const failures: string[] = [];
  const check: Check = (cond, msg) => {
    if (cond) console.log(`  PASS  ${msg}`);
    else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
  };
  return { check, failures };
}

export function summarize(failures: string[]): never {
  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  console.log(`${failures.length} failure(s):`);
  for (const f of failures) console.log("  - " + f);
  process.exit(1);
}

export async function getMrTanClientId(firmId: string): Promise<string> {
  const [c] = await withFirm(firmId, (tx) =>
    tx.select({ id: clients.id }).from(clients).where(eq(clients.name, "Mr Tan")).limit(1));
  if (!c) throw new Error("seed missing — Mr Tan client");
  return c.id;
}

export async function getVipDemoClientId(firmId: string): Promise<string | null> {
  const [c] = await withFirm(firmId, (tx) =>
    tx.select({ id: clients.id }).from(clients).where(eq(clients.name, "[3H-A.2] VIP demo client")).limit(1));
  return c?.id ?? null;
}

export async function getReferralChainClientId(firmId: string): Promise<string | null> {
  const [c] = await withFirm(firmId, (tx) =>
    tx.select({ id: clients.id }).from(clients).where(eq(clients.name, "[3H-A.2] Referral chain client")).limit(1));
  return c?.id ?? null;
}

export async function getDesignerOwnedProjectId(firmId: string): Promise<string> {
  const [p] = await withFirm(firmId, (tx) =>
    tx.select({ id: projects.id }).from(projects)
      .where(eq(projects.name, "[3C] Designer-owned project")).limit(1));
  if (!p) throw new Error("seed missing — [3C] designer project");
  return p.id;
}

export async function getOwnerUserId(firmId: string): Promise<string> {
  const [u] = await withFirm(firmId, (tx) =>
    tx.execute<{ id: string }>(
      dsql`SELECT id FROM users WHERE firm_id=${firmId} AND role='owner' LIMIT 1`,
    ));
  const id = (u as unknown as { id: string } | undefined)?.id;
  if (!id) throw new Error("seed missing — owner user");
  return id;
}

export async function getDesignerUserId(firmId: string): Promise<string> {
  const [u] = await withFirm(firmId, (tx) =>
    tx.select({ id: users.id }).from(users).where(eq(users.role, "designer")).limit(1));
  if (!u) throw new Error("seed missing — designer user");
  return u.id;
}

export { db, withFirm };
