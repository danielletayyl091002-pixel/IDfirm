import { and, asc, desc, eq, ilike, inArray, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { vendors } from "@/lib/db/schema";
import type { VendorInput, VendorRow } from "@/lib/validation/vendor";
import { encodeCursor, decodeCursor, PAGE_SIZE, type Cursor } from "@/lib/validation/pagination";

function toRow(r: typeof vendors.$inferSelect): VendorRow {
  return {
    id: r.id, name: r.name, uen: r.uen, gstRegistered: r.gstRegistered,
    paymentTermsDays: r.paymentTermsDays, contactEmail: r.contactEmail,
    xeroContactId: r.xeroContactId,
    bankAccount: r.bankAccount, // dev plaintext; envelope-encrypt in Phase 3
    createdAt: r.createdAt.toISOString(),
  };
}

export type VendorSort = "created_at:desc" | "created_at:asc" | "name:asc" | "name:desc";
export type VendorListParams = {
  firmId: string;
  search?: string;
  sort?: VendorSort;
  cursor?: string | null;
};

/**
 * Backwards-compatible entry point: if called with just a firmId (legacy
 * callers), behaves like the old `listVendors(firmId)` and returns an array.
 * Preferred new shape uses the params object and returns { rows, nextCursor }.
 */
export async function listVendors(firmId: string): Promise<VendorRow[]>;
export async function listVendors(p: VendorListParams): Promise<{ rows: VendorRow[]; nextCursor: string | null }>;
export async function listVendors(arg: string | VendorListParams): Promise<VendorRow[] | { rows: VendorRow[]; nextCursor: string | null }> {
  if (typeof arg === "string") {
    const { rows } = await listVendorsPaged({ firmId: arg });
    return rows;
  }
  return listVendorsPaged(arg);
}

async function listVendorsPaged(p: VendorListParams): Promise<{ rows: VendorRow[]; nextCursor: string | null }> {
  return withFirm(p.firmId, async (tx) => {
    const sort: VendorSort = p.sort ?? "created_at:desc";
    const cursor = decodeCursor(p.cursor ?? null);
    const isDefaultSort = sort === "created_at:desc";

    const filters = [
      p.search
        ? or(
            ilike(vendors.name, `%${p.search}%`),
            ilike(vendors.uen, `%${p.search}%`),
          )
        : undefined,
      // Cursor pagination only applies when using the default sort; other
      // sort fields fall back to LIMIT-only (first page).
      isDefaultSort && cursor
        ? dsql`(${vendors.createdAt}, ${vendors.id}) < (${new Date(cursor.createdAt)}, ${cursor.id})`
        : undefined,
    ].filter(Boolean);

    const orderBy = (() => {
      switch (sort) {
        case "name:asc":        return [asc(vendors.name),       asc(vendors.id)];
        case "name:desc":       return [desc(vendors.name),      desc(vendors.id)];
        case "created_at:asc":  return [asc(vendors.createdAt),  asc(vendors.id)];
        case "created_at:desc":
        default:                return [desc(vendors.createdAt), desc(vendors.id)];
      }
    })();

    const rows = await tx
      .select()
      .from(vendors)
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(...orderBy)
      .limit(PAGE_SIZE + 1);

    const page = rows.slice(0, PAGE_SIZE);
    const nextCursorObj: Cursor | null = isDefaultSort && rows.length > PAGE_SIZE
      ? { createdAt: page[page.length - 1]!.createdAt.toISOString(), id: page[page.length - 1]!.id }
      : null;

    return {
      rows: page.map(toRow),
      nextCursor: nextCursorObj ? encodeCursor(nextCursorObj) : null,
    };
  });
}

export async function getVendor(firmId: string, id: string): Promise<VendorRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(vendors).where(eq(vendors.id, id));
    return r ? toRow(r) : null;
  });
}

export async function createVendor(firmId: string, input: VendorInput): Promise<VendorRow> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.insert(vendors).values({
      firmId,
      name: input.name,
      uen: input.uen ?? null,
      gstRegistered: input.gstRegistered,
      paymentTermsDays: input.paymentTermsDays,
      contactEmail: input.contactEmail ?? null,
      xeroContactId: input.xeroContactId ?? null,
      bankAccount: input.bankAccount ?? null,
    }).returning();
    return toRow(r!);
  });
}

export async function updateVendor(firmId: string, id: string, input: VendorInput): Promise<VendorRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.update(vendors).set({
      name: input.name,
      uen: input.uen ?? null,
      gstRegistered: input.gstRegistered,
      paymentTermsDays: input.paymentTermsDays,
      contactEmail: input.contactEmail ?? null,
      xeroContactId: input.xeroContactId ?? null,
      bankAccount: input.bankAccount ?? null,
      updatedAt: new Date(),
    }).where(eq(vendors.id, id)).returning();
    return r ? toRow(r) : null;
  });
}

export async function deleteVendor(firmId: string, id: string): Promise<boolean> {
  return withFirm(firmId, async (tx) => {
    const res = await tx.delete(vendors).where(eq(vendors.id, id)).returning({ id: vendors.id });
    return res.length > 0;
  });
}

export async function deleteVendorsBulk(firmId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const res = await tx.delete(vendors).where(inArray(vendors.id, ids)).returning({ id: vendors.id });
    return res.length;
  });
}

export async function countVendors(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` }).from(vendors);
    return r?.n ?? 0;
  });
}
