import { and, desc, eq, ilike, inArray, or, lt, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { materialItems } from "@/lib/db/schema";
import type { MaterialInput, MaterialRow } from "@/lib/validation/material";
import { encodeCursor, decodeCursor, PAGE_SIZE, type Cursor } from "@/lib/validation/pagination";

export type MaterialListParams = {
  firmId: string;
  category?: string;
  search?: string;
  cursor?: string | null;
};

export async function listMaterials(p: MaterialListParams): Promise<{ rows: MaterialRow[]; nextCursor: string | null }> {
  return withFirm(p.firmId, async (tx) => {
    const cursor = decodeCursor(p.cursor ?? null);
    const filters = [
      p.category ? eq(materialItems.category, p.category) : undefined,
      p.search
        ? or(
            ilike(materialItems.description, `%${p.search}%`),
            ilike(materialItems.sku, `%${p.search}%`),
          )
        : undefined,
      cursor
        ? dsql`(${materialItems.createdAt}, ${materialItems.id}) < (${new Date(cursor.createdAt)}, ${cursor.id})`
        : undefined,
    ].filter(Boolean);

    const rows = await tx
      .select()
      .from(materialItems)
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(desc(materialItems.createdAt), desc(materialItems.id))
      .limit(PAGE_SIZE + 1);

    const page = rows.slice(0, PAGE_SIZE);
    const nextCursorObj: Cursor | null = rows.length > PAGE_SIZE
      ? { createdAt: page[page.length - 1]!.createdAt.toISOString(), id: page[page.length - 1]!.id }
      : null;

    return {
      rows: page.map(toRow),
      nextCursor: nextCursorObj ? encodeCursor(nextCursorObj) : null,
    };
  });
}

export async function countMaterials(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` }).from(materialItems);
    return r?.n ?? 0;
  });
}

export async function createMaterial(firmId: string, input: MaterialInput): Promise<MaterialRow> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx
      .insert(materialItems)
      .values({
        firmId,
        category: input.category,
        sku: input.sku ?? null,
        description: input.description,
        unit: input.unit,
        unitCostCents: input.unitCostSgd,
        markupPctBps: input.markupPctBps,
        vendor: input.vendor ?? null,
        leadTimeDays: input.leadTimeDays ?? null,
        hdbApproved: input.hdbApproved,
        tags: input.tags,
      })
      .returning();
    return toRow(row!);
  });
}

export async function createMaterialsBulk(firmId: string, inputs: MaterialInput[]): Promise<number> {
  if (inputs.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    await tx.insert(materialItems).values(
      inputs.map((input) => ({
        firmId,
        category: input.category,
        sku: input.sku ?? null,
        description: input.description,
        unit: input.unit,
        unitCostCents: input.unitCostSgd,
        markupPctBps: input.markupPctBps,
        vendor: input.vendor ?? null,
        leadTimeDays: input.leadTimeDays ?? null,
        hdbApproved: input.hdbApproved,
        tags: input.tags,
      })),
    );
    return inputs.length;
  });
}

export async function updateMaterial(firmId: string, id: string, input: MaterialInput): Promise<MaterialRow | null> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx
      .update(materialItems)
      .set({
        category: input.category,
        sku: input.sku ?? null,
        description: input.description,
        unit: input.unit,
        unitCostCents: input.unitCostSgd,
        markupPctBps: input.markupPctBps,
        vendor: input.vendor ?? null,
        leadTimeDays: input.leadTimeDays ?? null,
        hdbApproved: input.hdbApproved,
        tags: input.tags,
        updatedAt: new Date(),
      })
      .where(eq(materialItems.id, id))
      .returning();
    return row ? toRow(row) : null;
  });
}

export async function deleteMaterial(firmId: string, id: string): Promise<boolean> {
  return withFirm(firmId, async (tx) => {
    const res = await tx.delete(materialItems).where(eq(materialItems.id, id)).returning({ id: materialItems.id });
    return res.length > 0;
  });
}

/**
 * Delete up to 100 materials in a single tx. RLS enforces firm ownership —
 * IDs belonging to another firm simply don't match the query. Returns the
 * count actually deleted.
 */
export async function deleteMaterialsBulk(firmId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const res = await tx.delete(materialItems).where(inArray(materialItems.id, ids)).returning({ id: materialItems.id });
    return res.length;
  });
}

export async function bulkUpdateMaterialHdbApproved(firmId: string, ids: string[], hdbApproved: boolean): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const res = await tx.update(materialItems)
      .set({ hdbApproved, updatedAt: new Date() })
      .where(inArray(materialItems.id, ids))
      .returning({ id: materialItems.id });
    return res.length;
  });
}

export async function bulkUpdateMaterialCategory(firmId: string, ids: string[], category: string): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const res = await tx.update(materialItems)
      .set({ category, updatedAt: new Date() })
      .where(inArray(materialItems.id, ids))
      .returning({ id: materialItems.id });
    return res.length;
  });
}

export async function listAllMaterialsForExport(firmId: string): Promise<MaterialRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(materialItems).orderBy(desc(materialItems.createdAt));
    return rows.map(toRow);
  });
}

function toRow(r: typeof materialItems.$inferSelect): MaterialRow {
  return {
    id: r.id,
    category: r.category,
    sku: r.sku,
    description: r.description,
    unit: r.unit,
    unitCostCents: r.unitCostCents,
    markupPctBps: r.markupPctBps,
    vendor: r.vendor,
    leadTimeDays: r.leadTimeDays,
    hdbApproved: r.hdbApproved,
    tags: r.tags,
    createdAt: r.createdAt.toISOString(),
  };
}
