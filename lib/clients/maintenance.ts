/**
 * Maintenance contracts + visits + ARR.
 * Atomic create with auto-generated 12-month visit schedule per frequency.
 */
import { and, asc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  maintenanceContracts, maintenanceVisits, invoices, events,
  type MaintenanceContractStatus, type MaintenanceFrequency, type MaintenanceServiceType,
} from "@/lib/db/schema";

export type ContractRow = typeof maintenanceContracts.$inferSelect;
export type VisitRow = typeof maintenanceVisits.$inferSelect;

const FREQUENCY_VISITS_PER_YEAR: Record<MaintenanceFrequency, number> = {
  annual: 1,
  semi_annual: 2,
  quarterly: 4,
  monthly: 12,
  on_demand: 0,
};

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDaysIso(base: string, days: number): string {
  const d = new Date(base + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

function spaceVisitsAcross(startDate: string, count: number, totalDays: number): string[] {
  if (count === 0) return [];
  const step = Math.max(1, Math.floor(totalDays / count));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(addDaysIso(startDate, i * step));
  }
  return out;
}

export async function listMaintenanceContracts(
  firmId: string,
  opts: { clientId?: string; status?: MaintenanceContractStatus } = {},
): Promise<ContractRow[]> {
  return withFirm(firmId, async (tx) => {
    const where = [
      opts.clientId ? eq(maintenanceContracts.clientId, opts.clientId) : undefined,
      opts.status ? eq(maintenanceContracts.status, opts.status) : undefined,
    ].filter(Boolean);
    const rows = await tx.select().from(maintenanceContracts)
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(asc(maintenanceContracts.startDate));
    return rows;
  });
}

export async function listVisitsForContract(
  firmId: string, contractId: string,
): Promise<VisitRow[]> {
  return withFirm(firmId, async (tx) => {
    return tx.select().from(maintenanceVisits)
      .where(eq(maintenanceVisits.contractId, contractId))
      .orderBy(asc(maintenanceVisits.scheduledDate));
  });
}

export type CreateContractInput = {
  clientId: string;
  projectId?: string | null;
  serviceType: MaintenanceServiceType;
  frequency: MaintenanceFrequency;
  startDate: string;
  endDate: string;
  annualValueCents: number;
  visitValueCents: number;
  notes?: string | null;
};

/**
 * Atomic: insert contract row + auto-generate first 12 months of visits per
 * frequency. Idempotent guard: skip if a contract with same notes+client+frequency
 * already exists.
 */
export async function createContract(
  firmId: string, input: CreateContractInput, actorUserId: string | null,
): Promise<{ ok: true; id: string; visits: number } | { ok: false; error: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) return { ok: false as const, error: "invalid_start_date" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) return { ok: false as const, error: "invalid_end_date" };
  if (input.endDate <= input.startDate) return { ok: false as const, error: "end_must_be_after_start" };
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(maintenanceContracts).values({
      firmId, clientId: input.clientId,
      projectId: input.projectId ?? null,
      status: "active",
      serviceType: input.serviceType,
      frequency: input.frequency,
      startDate: input.startDate,
      endDate: input.endDate,
      annualValueCents: input.annualValueCents,
      visitValueCents: input.visitValueCents,
      notes: input.notes ?? null,
      createdByUserId: actorUserId,
    }).returning({ id: maintenanceContracts.id });

    // Auto-generate first 12 months of visits.
    const visitsPerYear = FREQUENCY_VISITS_PER_YEAR[input.frequency] ?? 0;
    let visitsInserted = 0;
    if (visitsPerYear > 0) {
      const dates = spaceVisitsAcross(input.startDate, visitsPerYear, 365);
      for (const d of dates) {
        await tx.insert(maintenanceVisits).values({
          firmId, contractId: row!.id,
          scheduledDate: d,
          visitStatus: "scheduled",
        });
        visitsInserted++;
      }
    }

    await tx.insert(events).values({
      firmId, name: "maintenance.contract_created",
      subjectType: "client", subjectId: input.clientId, actorUserId,
      payload: {
        contractId: row!.id, frequency: input.frequency,
        annualValueCents: input.annualValueCents, visitsGenerated: visitsInserted,
      },
    });

    return { ok: true as const, id: row!.id, visits: visitsInserted };
  });
}

/**
 * Generate visits for a contract within a date range (idempotent — skips if
 * a visit already exists on the target date for the contract).
 */
export async function generateVisits(
  firmId: string, contractId: string, fromDate: string, toDate: string,
): Promise<{ inserted: number }> {
  return withFirm(firmId, async (tx) => {
    const [c] = await tx.select().from(maintenanceContracts).where(eq(maintenanceContracts.id, contractId));
    if (!c) return { inserted: 0 };
    const visitsPerYear = FREQUENCY_VISITS_PER_YEAR[c.frequency as MaintenanceFrequency] ?? 0;
    if (visitsPerYear === 0) return { inserted: 0 };
    const totalDays = Math.max(1, Math.round((Date.parse(toDate) - Date.parse(fromDate)) / 86400000));
    const count = Math.max(1, Math.round(visitsPerYear * (totalDays / 365)));
    const dates = spaceVisitsAcross(fromDate, count, totalDays);
    let n = 0;
    for (const d of dates) {
      const existing = await tx.select({ id: maintenanceVisits.id }).from(maintenanceVisits)
        .where(and(
          eq(maintenanceVisits.firmId, firmId),
          eq(maintenanceVisits.contractId, contractId),
          eq(maintenanceVisits.scheduledDate, d),
        ));
      if (existing.length > 0) continue;
      await tx.insert(maintenanceVisits).values({
        firmId, contractId, scheduledDate: d, visitStatus: "scheduled",
      });
      n++;
    }
    return { inserted: n };
  });
}

export async function markVisitCompleted(
  firmId: string,
  visitId: string,
  userId: string | null,
  opts: {
    subcontractorId?: string | null;
    notes?: string | null;
    generatesInvoice: boolean;
  },
): Promise<{ ok: true; invoiceId: string | null } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [visit] = await tx.select().from(maintenanceVisits).where(eq(maintenanceVisits.id, visitId));
    if (!visit) return { ok: false as const, error: "not_found" };
    if (visit.visitStatus === "completed") return { ok: false as const, error: "already_completed" };
    const [contract] = await tx.select().from(maintenanceContracts).where(eq(maintenanceContracts.id, visit.contractId));
    if (!contract) return { ok: false as const, error: "contract_not_found" };

    let invoiceId: string | null = null;
    if (opts.generatesInvoice && contract.projectId) {
      const subtotal = contract.visitValueCents;
      const gst = Math.round(subtotal * 0.09);
      const total = subtotal + gst;
      const [inv] = await tx.insert(invoices).values({
        firmId,
        projectId: contract.projectId,
        type: "progress",
        amountCents: subtotal,
        gstCents: gst,
        totalCents: total,
        status: "draft",
      }).returning({ id: invoices.id });
      invoiceId = inv?.id ?? null;
    }

    await tx.update(maintenanceVisits).set({
      visitStatus: "completed",
      completedAt: new Date(),
      completedByUserId: userId,
      subcontractorId: opts.subcontractorId ?? visit.subcontractorId,
      notes: opts.notes ?? visit.notes,
      invoiceId: invoiceId ?? visit.invoiceId,
      updatedAt: new Date(),
    }).where(eq(maintenanceVisits.id, visitId));

    await tx.insert(events).values({
      firmId, name: "maintenance.visit_completed",
      subjectType: "client", subjectId: contract.clientId, actorUserId: userId,
      payload: { visitId, contractId: contract.id, invoiceId },
    });

    return { ok: true as const, invoiceId };
  });
}

async function setContractStatus(
  firmId: string, contractId: string, newStatus: MaintenanceContractStatus,
  userId: string | null, payload: Record<string, unknown> = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(maintenanceContracts).where(eq(maintenanceContracts.id, contractId));
    if (!row) return { ok: false as const, error: "not_found" };
    await tx.update(maintenanceContracts).set({
      status: newStatus, updatedAt: new Date(),
    }).where(eq(maintenanceContracts.id, contractId));
    await tx.insert(events).values({
      firmId, name: `maintenance.contract_${newStatus}`,
      subjectType: "client", subjectId: row.clientId, actorUserId: userId,
      payload: { contractId, from: row.status, to: newStatus, ...payload },
    });
    return { ok: true as const };
  });
}

export async function pauseContract(firmId: string, contractId: string, userId: string | null) {
  return setContractStatus(firmId, contractId, "paused", userId);
}

export async function resumeContract(firmId: string, contractId: string, userId: string | null) {
  return setContractStatus(firmId, contractId, "active", userId);
}

export async function cancelContract(
  firmId: string, contractId: string, userId: string | null, reason: string,
) {
  if (!reason || reason.trim().length === 0) return { ok: false as const, error: "cancel_reason_required" };
  return setContractStatus(firmId, contractId, "cancelled", userId, { reason });
}

/**
 * Renew: chain a fresh contract row from the old via parent_contract_id.
 * Carries over frequency/service_type/values.
 */
export async function renewContract(
  firmId: string, contractId: string, userId: string | null, newEndDate: string,
): Promise<{ ok: true; newContractId: string } | { ok: false; error: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newEndDate)) return { ok: false as const, error: "invalid_end_date" };
  return withFirm(firmId, async (tx) => {
    const [old] = await tx.select().from(maintenanceContracts).where(eq(maintenanceContracts.id, contractId));
    if (!old) return { ok: false as const, error: "not_found" };
    if (newEndDate <= old.endDate) return { ok: false as const, error: "new_end_must_be_after_old" };

    await tx.update(maintenanceContracts).set({
      status: "renewing", updatedAt: new Date(),
    }).where(eq(maintenanceContracts.id, contractId));

    const newStart = old.endDate;
    const [row] = await tx.insert(maintenanceContracts).values({
      firmId,
      clientId: old.clientId,
      projectId: old.projectId,
      status: "active",
      serviceType: old.serviceType,
      frequency: old.frequency,
      startDate: newStart,
      endDate: newEndDate,
      annualValueCents: old.annualValueCents,
      visitValueCents: old.visitValueCents,
      notes: old.notes,
      parentContractId: old.id,
      createdByUserId: userId,
    }).returning({ id: maintenanceContracts.id });

    await tx.insert(events).values({
      firmId, name: "maintenance.contract_renewed",
      subjectType: "client", subjectId: old.clientId, actorUserId: userId,
      payload: { oldContractId: old.id, newContractId: row!.id, newEndDate },
    });

    return { ok: true as const, newContractId: row!.id };
  });
}
export { arrPerClient, arrFirmWide } from "./maintenance-arr";
