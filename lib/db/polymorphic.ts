import { eq } from "drizzle-orm";
import { withFirm, type Tx } from "@/lib/db/client";
import {
  POLY_ENTITY_TYPES, type PolyEntityType,
  leads, clients, projects, quotes, contracts, invoices, vendors,
  purchaseOrders, goodsReceivedNotes, supplierInvoices, paymentRuns,
  documents, commsMessages, projectMilestones,
} from "@/lib/db/schema";

/**
 * Polymorphic entity validator. Every note / task / tag insert must call
 * validateEntityExists() / requireEntity() to ensure (entity_type, entity_id)
 * resolves to a real row visible to the caller's firm. RLS enforces firm
 * ownership at read time — this helper is the app-layer guard against a
 * bogus (entity_type, entity_id) reference reaching the DB.
 *
 * Implementation uses drizzle's query builder per entity_type — a switch
 * over a concrete table keeps everything typed and avoids raw SQL. The
 * id column shape is identical across tables, so each branch returns a
 * uniform "exists" boolean.
 */

export function isValidEntityType(t: string): t is PolyEntityType {
  return (POLY_ENTITY_TYPES as readonly string[]).includes(t);
}

async function existsInTable(tx: Tx, entityType: PolyEntityType, entityId: string): Promise<boolean> {
  // Each case uses the concrete drizzle table. A switch is verbose but
  // keeps the query builder type-safe and the audit:phase1 no-raw-SQL
  // rule satisfied.
  switch (entityType) {
    case "lead":                return (await tx.select({ id: leads.id }).from(leads).where(eq(leads.id, entityId)).limit(1)).length > 0;
    case "client":              return (await tx.select({ id: clients.id }).from(clients).where(eq(clients.id, entityId)).limit(1)).length > 0;
    case "project":             return (await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, entityId)).limit(1)).length > 0;
    case "quote":
    case "variation":           return (await tx.select({ id: quotes.id }).from(quotes).where(eq(quotes.id, entityId)).limit(1)).length > 0;
    case "contract":            return (await tx.select({ id: contracts.id }).from(contracts).where(eq(contracts.id, entityId)).limit(1)).length > 0;
    case "invoice":             return (await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.id, entityId)).limit(1)).length > 0;
    case "vendor":              return (await tx.select({ id: vendors.id }).from(vendors).where(eq(vendors.id, entityId)).limit(1)).length > 0;
    case "purchase_order":      return (await tx.select({ id: purchaseOrders.id }).from(purchaseOrders).where(eq(purchaseOrders.id, entityId)).limit(1)).length > 0;
    case "goods_received_note": return (await tx.select({ id: goodsReceivedNotes.id }).from(goodsReceivedNotes).where(eq(goodsReceivedNotes.id, entityId)).limit(1)).length > 0;
    case "supplier_invoice":    return (await tx.select({ id: supplierInvoices.id }).from(supplierInvoices).where(eq(supplierInvoices.id, entityId)).limit(1)).length > 0;
    case "payment_run":         return (await tx.select({ id: paymentRuns.id }).from(paymentRuns).where(eq(paymentRuns.id, entityId)).limit(1)).length > 0;
    case "document":            return (await tx.select({ id: documents.id }).from(documents).where(eq(documents.id, entityId)).limit(1)).length > 0;
    case "comms_message":       return (await tx.select({ id: commsMessages.id }).from(commsMessages).where(eq(commsMessages.id, entityId)).limit(1)).length > 0;
    case "project_milestone":   return (await tx.select({ id: projectMilestones.id }).from(projectMilestones).where(eq(projectMilestones.id, entityId)).limit(1)).length > 0;
  }
}

/**
 * Returns true iff (entityType, entityId) resolves to a row visible to the
 * caller (i.e., same firm via RLS). Used by notes/tasks/tags insert paths.
 */
export async function validateEntityExists(
  firmId: string,
  entityType: PolyEntityType,
  entityId: string,
): Promise<boolean> {
  return withFirm(firmId, (tx) => existsInTable(tx, entityType, entityId));
}

export type PolymorphicError =
  | { ok: false; error: "invalid_entity_type" }
  | { ok: false; error: "entity_not_found" };

export async function requireEntity(firmId: string, entityType: string, entityId: string): Promise<
  | { ok: true; entityType: PolyEntityType }
  | PolymorphicError
> {
  if (!isValidEntityType(entityType)) return { ok: false, error: "invalid_entity_type" };
  const exists = await validateEntityExists(firmId, entityType, entityId);
  return exists ? { ok: true, entityType } : { ok: false, error: "entity_not_found" };
}
