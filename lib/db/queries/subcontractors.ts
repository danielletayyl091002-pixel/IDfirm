import { desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  events,
  subcontractors,
  subcontractorRateCards,
  subcontractorProjectAssignments,
  subcontractorComplianceDocs,
  subcontractorMetrics,
  vendors,
  type Trade,
  type SubcontractorStatus,
} from "@/lib/db/schema";

/**
 * Subcontractor core CRUD + lifecycle helpers (slice 3E).
 *
 * Mutations: withFirm + atomic + emit `subcontractor.*` events.
 * Listing/filtering helpers live in `subcontractors-list.ts`.
 */

export type SubcontractorRow = {
  id: string;
  name: string;
  companyName: string | null;
  trades: Trade[];
  status: SubcontractorStatus;
  preferred: boolean;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  uen: string | null;
  notes: string | null;
  linkedVendorId: string | null;
  blacklistReason: string | null;
  blacklistedAt: string | null;
  bizsafeLevel: string | null;
  bizsafeExpiryDate: string | null;
  createdAt: string;
  updatedAt: string;
};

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

export {
  listSubcontractors, listByTrade, countExpiringComplianceForFirm,
  type SubcontractorListFilters,
} from "./subcontractors-list";

export type SubcontractorDetail = {
  sub: SubcontractorRow;
  rateCards: Array<typeof subcontractorRateCards.$inferSelect>;
  recentAssignments: Array<typeof subcontractorProjectAssignments.$inferSelect>;
  complianceDocs: Array<typeof subcontractorComplianceDocs.$inferSelect>;
  metrics: typeof subcontractorMetrics.$inferSelect | null;
};

export async function getSubcontractor(firmId: string, id: string): Promise<SubcontractorDetail | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(subcontractors).where(eq(subcontractors.id, id));
    if (!r) return null;
    const [rc, ra, cd, mx] = await Promise.all([
      tx.select().from(subcontractorRateCards).where(eq(subcontractorRateCards.subcontractorId, id))
        .orderBy(desc(subcontractorRateCards.effectiveFrom)).limit(50),
      tx.select().from(subcontractorProjectAssignments).where(eq(subcontractorProjectAssignments.subcontractorId, id))
        .orderBy(desc(subcontractorProjectAssignments.createdAt)).limit(50),
      tx.select().from(subcontractorComplianceDocs).where(eq(subcontractorComplianceDocs.subcontractorId, id))
        .orderBy(desc(subcontractorComplianceDocs.createdAt)).limit(50),
      tx.select().from(subcontractorMetrics).where(eq(subcontractorMetrics.subcontractorId, id)).then((rows) => rows[0] ?? null),
    ]);
    return { sub: toRow(r), rateCards: rc, recentAssignments: ra, complianceDocs: cd, metrics: mx };
  });
}

export type SubcontractorInput = {
  name: string;
  companyName?: string | null;
  trades?: Trade[];
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  uen?: string | null;
  notes?: string | null;
  preferred?: boolean;
};

export async function createSubcontractor(
  firmId: string, input: SubcontractorInput, actorUserId: string | null,
): Promise<SubcontractorRow> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.insert(subcontractors).values({
      firmId,
      name: input.name,
      companyName: input.companyName ?? null,
      trades: input.trades ?? [],
      contactName: input.contactName ?? null,
      contactPhone: input.contactPhone ?? null,
      contactEmail: input.contactEmail ?? null,
      uen: input.uen ?? null,
      notes: input.notes ?? null,
      preferred: input.preferred ?? false,
      createdByUserId: actorUserId,
    }).returning();
    await tx.insert(events).values({
      firmId, name: "subcontractor.created", subjectType: "subcontractor",
      subjectId: r!.id, actorUserId, payload: { name: r!.name },
    });
    return toRow(r!);
  });
}

export async function updateSubcontractor(
  firmId: string, id: string, input: Partial<SubcontractorInput>, actorUserId: string | null,
): Promise<SubcontractorRow | null> {
  return withFirm(firmId, async (tx) => {
    const patch: Partial<typeof subcontractors.$inferInsert> = { updatedAt: new Date() };
    if (input.name !== undefined) patch.name = input.name;
    if (input.companyName !== undefined) patch.companyName = input.companyName ?? null;
    if (input.trades !== undefined) patch.trades = input.trades;
    if (input.contactName !== undefined) patch.contactName = input.contactName ?? null;
    if (input.contactPhone !== undefined) patch.contactPhone = input.contactPhone ?? null;
    if (input.contactEmail !== undefined) patch.contactEmail = input.contactEmail ?? null;
    if (input.uen !== undefined) patch.uen = input.uen ?? null;
    if (input.notes !== undefined) patch.notes = input.notes ?? null;
    if (input.preferred !== undefined) patch.preferred = input.preferred;
    const [r] = await tx.update(subcontractors).set(patch).where(eq(subcontractors.id, id)).returning();
    if (!r) return null;
    await tx.insert(events).values({
      firmId, name: "subcontractor.updated", subjectType: "subcontractor",
      subjectId: id, actorUserId, payload: {},
    });
    return toRow(r);
  });
}

export async function markPreferred(firmId: string, id: string, preferred: boolean, actorUserId: string | null): Promise<boolean> {
  return withFirm(firmId, async (tx) => {
    const r = await tx.update(subcontractors).set({ preferred, updatedAt: new Date() })
      .where(eq(subcontractors.id, id)).returning({ id: subcontractors.id });
    if (r.length === 0) return false;
    await tx.insert(events).values({
      firmId, name: preferred ? "subcontractor.preferred" : "subcontractor.unpreferred",
      subjectType: "subcontractor", subjectId: id, actorUserId, payload: {},
    });
    return true;
  });
}

export async function blacklistSubcontractor(
  firmId: string, id: string, reason: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!reason || !reason.trim()) return { ok: false, error: "reason_required" };
  return withFirm(firmId, async (tx) => {
    const r = await tx.update(subcontractors).set({
      status: "blacklisted",
      blacklistReason: reason.slice(0, 2000),
      blacklistedAt: new Date(),
      blacklistedByUserId: actorUserId,
      updatedAt: new Date(),
    }).where(eq(subcontractors.id, id)).returning({ id: subcontractors.id });
    if (r.length === 0) return { ok: false as const, error: "not_found" };
    await tx.insert(events).values({
      firmId, name: "subcontractor.blacklisted", subjectType: "subcontractor",
      subjectId: id, actorUserId, payload: { reason: reason.slice(0, 500) },
    });
    return { ok: true as const };
  });
}

export async function restoreSubcontractor(
  firmId: string, id: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const r = await tx.update(subcontractors).set({
      status: "active", blacklistReason: null, blacklistedAt: null,
      blacklistedByUserId: null, updatedAt: new Date(),
    }).where(eq(subcontractors.id, id)).returning({ id: subcontractors.id });
    if (r.length === 0) return { ok: false as const, error: "not_found" };
    await tx.insert(events).values({
      firmId, name: "subcontractor.restored", subjectType: "subcontractor",
      subjectId: id, actorUserId, payload: {},
    });
    return { ok: true as const };
  });
}

/**
 * Bidirectional vendor↔subcontractor link. Sets both pointers atomically.
 * Pass vendorId=null to unlink.
 */
export async function linkVendor(
  firmId: string, subId: string, vendorId: string | null, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [sub] = await tx.select().from(subcontractors).where(eq(subcontractors.id, subId));
    if (!sub) return { ok: false as const, error: "subcontractor_not_found" };
    if (sub.linkedVendorId) {
      await tx.update(vendors).set({ linkedSubcontractorId: null, updatedAt: new Date() })
        .where(eq(vendors.id, sub.linkedVendorId));
    }
    if (vendorId) {
      const [v] = await tx.select().from(vendors).where(eq(vendors.id, vendorId));
      if (!v) return { ok: false as const, error: "vendor_not_found" };
      if (v.linkedSubcontractorId && v.linkedSubcontractorId !== subId) {
        await tx.update(subcontractors).set({ linkedVendorId: null, updatedAt: new Date() })
          .where(eq(subcontractors.id, v.linkedSubcontractorId));
      }
      await tx.update(vendors).set({ linkedSubcontractorId: subId, updatedAt: new Date() })
        .where(eq(vendors.id, vendorId));
      await tx.update(subcontractors).set({ linkedVendorId: vendorId, updatedAt: new Date() })
        .where(eq(subcontractors.id, subId));
    } else {
      await tx.update(subcontractors).set({ linkedVendorId: null, updatedAt: new Date() })
        .where(eq(subcontractors.id, subId));
    }
    await tx.insert(events).values({
      firmId, name: "subcontractor.vendor_linked", subjectType: "subcontractor",
      subjectId: subId, actorUserId, payload: { vendorId },
    });
    return { ok: true as const };
  });
}
