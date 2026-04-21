/**
 * withReport: wraps withFirm + sets SET LOCAL statement_timeout='5s',
 * translates Postgres timeout errors into ReportError('query_timeout'),
 * and logs every run to report_runs.
 */

import { sql as dsql, eq, and, isNull } from "drizzle-orm";
import { withFirm, db } from "@/lib/db/client";
import { reportDefinitions, reportRuns } from "@/lib/db/schema";
import { ReportError } from "./types";
import type { ReportKey } from "./types";

type TxArg = Parameters<Parameters<typeof withFirm>[1]>[0];

export async function withReport<T>(
  firmId: string,
  reportKey: ReportKey,
  filters: unknown,
  fn: (tx: TxArg) => Promise<T>,
): Promise<{ result: T; durationMs: number }> {
  const started = Date.now();
  let result: T;
  try {
    result = await withFirm(firmId, async (tx) => {
      await tx.execute(dsql`SET LOCAL statement_timeout = '5s'`);
      return fn(tx);
    });
  } catch (e) {
    if (e instanceof Error && /statement timeout|canceling statement/i.test(e.message)) {
      throw new ReportError("query_timeout", "Report query exceeded 5s timeout — narrow the filters.");
    }
    throw e;
  }
  const durationMs = Date.now() - started;

  // Logging path. Composite FK on (report_runs.definition_id, firm_id) →
  // report_definitions(id, firm_id) rejects tenant runs that point at a
  // global (firm_id IS NULL). So: materialize a firm-scoped copy on first
  // run, cache it, and log against that.
  try {
    const defId = await ensureFirmScopedReportDef(firmId, reportKey);
    if (defId) {
      await withFirm(firmId, (tx) => tx.insert(reportRuns).values({
        firmId, definitionId: defId,
        outputUrl: null,
        deliveredTo: { filters: filters as Record<string, unknown>, durationMs },
      }));
    }
  } catch {
    // Logging is best-effort — the report result itself is the product.
  }
  return { result, durationMs };
}

async function ensureFirmScopedReportDef(firmId: string, reportKey: ReportKey): Promise<string | null> {
  // Owner connection: we intentionally read both global and firm-scoped
  // defs here without going through withFirm, because the bespoke policy
  // permits reading globals anyway.
  const [firmDef] = await db.select({ id: reportDefinitions.id })
    .from(reportDefinitions)
    .where(and(eq(reportDefinitions.firmId, firmId), eq(reportDefinitions.name, reportKey)));
  if (firmDef) return firmDef.id;

  const [globalDef] = await db.select({ id: reportDefinitions.id, spec: reportDefinitions.spec })
    .from(reportDefinitions)
    .where(and(isNull(reportDefinitions.firmId), eq(reportDefinitions.name, reportKey)));
  if (!globalDef) return null;

  // Copy as firm-scoped. Uses withFirm so RLS INSERT check passes
  // (firm_id = current_firm_id()).
  const created = await withFirm(firmId, (tx) => tx.insert(reportDefinitions).values({
    firmId, name: reportKey, spec: globalDef.spec as Record<string, unknown>,
    createdBy: null,
  }).returning({ id: reportDefinitions.id }));
  return created[0]?.id ?? null;
}
