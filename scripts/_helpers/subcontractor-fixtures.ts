/**
 * Shared helpers for verify-subcontractors-* scripts.
 * Provides firm IDs, owner-user lookup, and id helpers used across the
 * core / assignments / compliance verify splits.
 */
import { sql as dsql } from "drizzle-orm";
import { db, withFirm } from "@/lib/db/client";
import { subcontractors, projects } from "@/lib/db/schema";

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

export async function getFirstProjectId(firmId: string): Promise<string> {
  const [p] = await withFirm(firmId, (tx) =>
    tx.select({ id: projects.id }).from(projects).orderBy(projects.createdAt).limit(1));
  if (!p) throw new Error("seed missing — no project for firm");
  return p.id;
}

export async function getFirstSubId(firmId: string): Promise<string> {
  const [s] = await withFirm(firmId, (tx) =>
    tx.select({ id: subcontractors.id }).from(subcontractors).limit(1));
  if (!s) throw new Error("seed missing — no subcontractor for firm");
  return s.id;
}

export async function getOwnerUserId(firmId: string): Promise<string> {
  const [u] = await withFirm(firmId, (tx) =>
    tx.execute<{ id: string }>(
      dsql`SELECT id FROM users WHERE firm_id=${firmId} AND role='owner' LIMIT 1`,
    ));
  const id = (u as unknown as { id: string } | undefined)?.id;
  if (!id) throw new Error("seed missing — no owner user for firm");
  return id;
}

export { db, withFirm };
