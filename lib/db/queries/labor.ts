import { and, desc, eq, inArray, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { laborRates } from "@/lib/db/schema";
import type { LaborInput, LaborRow } from "@/lib/validation/labor";
import { LABOR_UNITS } from "@/lib/validation/labor";
import { encodeCursor, decodeCursor, PAGE_SIZE, type Cursor } from "@/lib/validation/pagination";

export async function listLabor(p: { firmId: string; cursor?: string | null }): Promise<{ rows: LaborRow[]; nextCursor: string | null }> {
  return withFirm(p.firmId, async (tx) => {
    const cursor = decodeCursor(p.cursor ?? null);
    const filters = cursor
      ? [dsql`(${laborRates.createdAt}, ${laborRates.id}) < (${new Date(cursor.createdAt)}, ${cursor.id})`]
      : [];

    const rows = await tx
      .select()
      .from(laborRates)
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(desc(laborRates.createdAt), desc(laborRates.id))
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

export async function countLabor(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` }).from(laborRates);
    return r?.n ?? 0;
  });
}

export async function createLabor(firmId: string, input: LaborInput): Promise<LaborRow> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx
      .insert(laborRates)
      .values({ firmId, trade: input.trade, rateCents: input.rateSgd, unit: input.unit })
      .returning();
    return toRow(row!);
  });
}

export async function createLaborBulk(firmId: string, inputs: LaborInput[]): Promise<number> {
  if (inputs.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    await tx.insert(laborRates).values(
      inputs.map((i) => ({ firmId, trade: i.trade, rateCents: i.rateSgd, unit: i.unit })),
    );
    return inputs.length;
  });
}

export async function updateLabor(firmId: string, id: string, input: LaborInput): Promise<LaborRow | null> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx
      .update(laborRates)
      .set({ trade: input.trade, rateCents: input.rateSgd, unit: input.unit, updatedAt: new Date() })
      .where(eq(laborRates.id, id))
      .returning();
    return row ? toRow(row) : null;
  });
}

export async function deleteLabor(firmId: string, id: string): Promise<boolean> {
  return withFirm(firmId, async (tx) => {
    const res = await tx.delete(laborRates).where(eq(laborRates.id, id)).returning({ id: laborRates.id });
    return res.length > 0;
  });
}

export async function deleteLaborBulk(firmId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const res = await tx.delete(laborRates).where(inArray(laborRates.id, ids)).returning({ id: laborRates.id });
    return res.length;
  });
}

export async function listAllLaborForExport(firmId: string): Promise<LaborRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(laborRates).orderBy(desc(laborRates.createdAt));
    return rows.map(toRow);
  });
}

function toRow(r: typeof laborRates.$inferSelect): LaborRow {
  return {
    id: r.id,
    trade: r.trade,
    rateCents: r.rateCents,
    unit: r.unit as (typeof LABOR_UNITS)[number],
    createdAt: r.createdAt.toISOString(),
  };
}
