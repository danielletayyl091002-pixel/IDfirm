import { and, asc, desc, eq, gte, lte, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  events, subcontractors, subcontractorComplianceDocs,
} from "@/lib/db/schema";

export type ComplianceRow = {
  id: string;
  subcontractorId: string;
  subName?: string | null;
  docType: string;
  reference: string | null;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  status: "valid" | "expiring" | "expired" | "revoked" | "pending";
  documentId: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

function toRow(r: typeof subcontractorComplianceDocs.$inferSelect, subName?: string | null): ComplianceRow {
  return {
    id: r.id,
    subcontractorId: r.subcontractorId,
    subName,
    docType: r.docType,
    reference: r.reference,
    issuer: r.issuer,
    issuedOn: r.issuedOn,
    expiresOn: r.expiresOn,
    status: r.status as ComplianceRow["status"],
    documentId: r.documentId,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/**
 * Compute live status from expiry: app-side classification matches DB
 * CHECK enum. <today → expired, ≤30d → expiring, else → valid. revoked
 * is sticky (never reclassified).
 */
export function computeStatus(
  current: ComplianceRow["status"], expiresOn: string | null,
): ComplianceRow["status"] {
  if (current === "revoked" || current === "pending") return current;
  if (!expiresOn) return "valid";
  const today = new Date().toISOString().slice(0, 10);
  if (expiresOn < today) return "expired";
  const cutoff = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  if (expiresOn <= cutoff) return "expiring";
  return "valid";
}

export async function listCompliance(firmId: string, subId: string): Promise<ComplianceRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(subcontractorComplianceDocs)
      .where(eq(subcontractorComplianceDocs.subcontractorId, subId))
      .orderBy(asc(subcontractorComplianceDocs.expiresOn));
    return rows.map((r) => toRow(r));
  });
}

export async function getExpiring(firmId: string, withinDays: number): Promise<ComplianceRow[]> {
  return withFirm(firmId, async (tx) => {
    const today = new Date().toISOString().slice(0, 10);
    const cutoff = new Date(Date.now() + withinDays * 86_400_000).toISOString().slice(0, 10);
    const rows = await tx.select({
      d: subcontractorComplianceDocs, name: subcontractors.name,
    }).from(subcontractorComplianceDocs)
      .leftJoin(subcontractors, eq(subcontractors.id, subcontractorComplianceDocs.subcontractorId))
      .where(and(
        dsql`${subcontractorComplianceDocs.expiresOn} IS NOT NULL`,
        gte(subcontractorComplianceDocs.expiresOn, today),
        lte(subcontractorComplianceDocs.expiresOn, cutoff),
      ))
      .orderBy(asc(subcontractorComplianceDocs.expiresOn));
    return rows.map((r) => toRow(r.d, r.name));
  });
}

export type ComplianceInput = {
  subcontractorId: string;
  docType: string;
  reference?: string | null;
  issuer?: string | null;
  issuedOn?: string | null;
  expiresOn?: string | null;
  documentId?: string | null;
  notes?: string | null;
};

export async function createCompliance(
  firmId: string, input: ComplianceInput, actorUserId: string | null,
): Promise<ComplianceRow> {
  return withFirm(firmId, async (tx) => {
    const liveStatus = computeStatus("valid", input.expiresOn ?? null);
    const [r] = await tx.insert(subcontractorComplianceDocs).values({
      firmId,
      subcontractorId: input.subcontractorId,
      docType: input.docType,
      reference: input.reference ?? null,
      issuer: input.issuer ?? null,
      issuedOn: input.issuedOn ?? null,
      expiresOn: input.expiresOn ?? null,
      status: liveStatus,
      documentId: input.documentId ?? null,
      notes: input.notes ?? null,
    }).returning();
    await tx.insert(events).values({
      firmId, name: "subcontractor.compliance_added", subjectType: "subcontractor",
      subjectId: input.subcontractorId, actorUserId,
      payload: { docType: input.docType, expiresOn: input.expiresOn ?? null, status: liveStatus },
    });
    return toRow(r!);
  });
}

export async function updateCompliance(
  firmId: string, id: string, patch: Partial<ComplianceInput>, actorUserId: string | null,
): Promise<ComplianceRow | null> {
  return withFirm(firmId, async (tx) => {
    const [old] = await tx.select().from(subcontractorComplianceDocs)
      .where(eq(subcontractorComplianceDocs.id, id));
    if (!old) return null;
    const next: Partial<typeof subcontractorComplianceDocs.$inferInsert> = { updatedAt: new Date() };
    if (patch.docType !== undefined) next.docType = patch.docType;
    if (patch.reference !== undefined) next.reference = patch.reference ?? null;
    if (patch.issuer !== undefined) next.issuer = patch.issuer ?? null;
    if (patch.issuedOn !== undefined) next.issuedOn = patch.issuedOn ?? null;
    if (patch.expiresOn !== undefined) next.expiresOn = patch.expiresOn ?? null;
    if (patch.documentId !== undefined) next.documentId = patch.documentId ?? null;
    if (patch.notes !== undefined) next.notes = patch.notes ?? null;
    const expires = next.expiresOn !== undefined ? next.expiresOn ?? null : old.expiresOn;
    next.status = computeStatus(old.status as ComplianceRow["status"], expires ?? null);
    const [r] = await tx.update(subcontractorComplianceDocs).set(next)
      .where(eq(subcontractorComplianceDocs.id, id)).returning();
    await tx.insert(events).values({
      firmId, name: "subcontractor.compliance_updated", subjectType: "subcontractor",
      subjectId: old.subcontractorId, actorUserId, payload: { docId: id },
    });
    return r ? toRow(r) : null;
  });
}

export async function revokeCompliance(
  firmId: string, id: string, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [old] = await tx.select().from(subcontractorComplianceDocs)
      .where(eq(subcontractorComplianceDocs.id, id));
    if (!old) return { ok: false as const, error: "not_found" };
    await tx.update(subcontractorComplianceDocs).set({
      status: "revoked", updatedAt: new Date(),
    }).where(eq(subcontractorComplianceDocs.id, id));
    await tx.insert(events).values({
      firmId, name: "subcontractor.compliance_revoked", subjectType: "subcontractor",
      subjectId: old.subcontractorId, actorUserId, payload: { docId: id },
    });
    return { ok: true as const };
  });
}

void desc;
