/**
 * ARR (Annual Recurring Revenue) helpers — sliced out of maintenance.ts
 * to keep that file under the 300 LoC cap.
 */
import { eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  maintenanceContracts,
  type MaintenanceContractStatus,
} from "@/lib/db/schema";

/** Sum of active annual_value_cents per client. */
export async function arrPerClient(firmId: string): Promise<Map<string, number>> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      clientId: maintenanceContracts.clientId,
      arr: dsql<number>`COALESCE(SUM(${maintenanceContracts.annualValueCents})::bigint, 0)::int8`,
    }).from(maintenanceContracts)
      .where(eq(maintenanceContracts.status, "active" as MaintenanceContractStatus))
      .groupBy(maintenanceContracts.clientId);
    const out = new Map<string, number>();
    for (const r of rows) out.set(r.clientId, Number(r.arr ?? 0));
    return out;
  });
}

/** Total firm-wide active ARR. */
export async function arrFirmWide(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({
      total: dsql<number>`COALESCE(SUM(${maintenanceContracts.annualValueCents})::bigint, 0)::int8`,
    }).from(maintenanceContracts)
      .where(eq(maintenanceContracts.status, "active" as MaintenanceContractStatus));
    return Number(r?.total ?? 0);
  });
}
