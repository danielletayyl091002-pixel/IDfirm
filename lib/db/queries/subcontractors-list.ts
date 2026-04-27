import { and, desc, eq, ilike, inArray, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  subcontractors, subcontractorComplianceDocs,
  type Trade, type SubcontractorStatus,
} from "@/lib/db/schema";
import type { SubcontractorRow } from "./subcontractors";

function toRow(r: typeof subcontractors.$inferSelect): SubcontractorRow {
  return {
    id: r.id,
    name: r.name,
    companyName: r.companyName,
    trades: (r.trades ?? []) as Trade[],
    status: r.status,
    preferred: r.preferred,
    contactName: r.contactName,
    contactPhone: r.contactPhone,
    contactEmail: r.contactEmail,
    uen: r.uen,
    notes: r.notes,
    linkedVendorId: r.linkedVendorId,
    blacklistReason: r.blacklistReason,
    blacklistedAt: r.blacklistedAt?.toISOString() ?? null,
    bizsafeLevel: r.bizsafeLevel,
    bizsafeExpiryDate: r.bizsafeExpiryDate,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export type SubcontractorListFilters = {
  status?: SubcontractorStatus;
  trade?: Trade;
  preferred?: boolean;
  search?: string;
  expiringComplianceWithinDays?: number;
};

export async function listSubcontractors(
  firmId: string,
  filters: SubcontractorListFilters = {},
): Promise<SubcontractorRow[]> {
  return withFirm(firmId, async (tx) => {
    const where = [
      filters.status ? eq(subcontractors.status, filters.status) : undefined,
      filters.preferred !== undefined ? eq(subcontractors.preferred, filters.preferred) : undefined,
      filters.trade ? dsql`${filters.trade}::trade = ANY(${subcontractors.trades})` : undefined,
      filters.search
        ? or(
            ilike(subcontractors.name, `%${filters.search}%`),
            ilike(subcontractors.companyName, `%${filters.search}%`),
            ilike(subcontractors.uen, `%${filters.search}%`),
          )
        : undefined,
    ].filter(Boolean);

    if (filters.expiringComplianceWithinDays) {
      const today = new Date().toISOString().slice(0, 10);
      const cutoff = new Date(Date.now() + filters.expiringComplianceWithinDays * 86_400_000)
        .toISOString().slice(0, 10);
      const subIdsRows = await tx.select({ subId: subcontractorComplianceDocs.subcontractorId })
        .from(subcontractorComplianceDocs)
        .where(and(
          dsql`${subcontractorComplianceDocs.expiresOn} IS NOT NULL`,
          dsql`${subcontractorComplianceDocs.expiresOn} <= ${cutoff}::date`,
          dsql`${subcontractorComplianceDocs.expiresOn} >= ${today}::date`,
        ));
      const ids = Array.from(new Set(subIdsRows.map((r) => r.subId)));
      if (ids.length === 0) return [];
      where.push(inArray(subcontractors.id, ids));
    }

    const rows = await tx.select().from(subcontractors)
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(desc(subcontractors.preferred), desc(subcontractors.updatedAt))
      .limit(200);
    return rows.map(toRow);
  });
}

export async function listByTrade(
  firmId: string,
  trade: Trade,
  opts: { preferredFirst?: boolean } = {},
): Promise<SubcontractorRow[]> {
  return withFirm(firmId, async (tx) => {
    const order = opts.preferredFirst
      ? [desc(subcontractors.preferred), desc(subcontractors.updatedAt)]
      : [desc(subcontractors.updatedAt)];
    const rows = await tx.select().from(subcontractors)
      .where(and(
        dsql`${trade}::trade = ANY(${subcontractors.trades})`,
        eq(subcontractors.status, "active"),
      ))
      .orderBy(...order).limit(50);
    return rows.map(toRow);
  });
}

export async function countExpiringComplianceForFirm(firmId: string, withinDays = 30): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const cutoff = new Date(Date.now() + withinDays * 86_400_000).toISOString().slice(0, 10);
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(subcontractorComplianceDocs)
      .where(and(
        dsql`${subcontractorComplianceDocs.expiresOn} IS NOT NULL`,
        dsql`${subcontractorComplianceDocs.expiresOn} <= ${cutoff}::date`,
        dsql`${subcontractorComplianceDocs.expiresOn} >= ${today}::date`,
      ));
    return r?.n ?? 0;
  });
}
