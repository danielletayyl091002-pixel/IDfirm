"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { MaterialInputSchema } from "@/lib/validation/material";
import { LaborInputSchema } from "@/lib/validation/labor";
import {
  createMaterial,
  createMaterialsBulk,
  deleteMaterial,
  deleteMaterialsBulk,
  bulkUpdateMaterialHdbApproved,
  bulkUpdateMaterialCategory,
  updateMaterial,
} from "@/lib/db/queries/materials";
import {
  createLabor,
  createLaborBulk,
  deleteLabor,
  deleteLaborBulk,
  updateLabor,
} from "@/lib/db/queries/labor";
import { parseBulkIds, type BulkActionRes, bulkFkOrDbError } from "@/lib/validation/bulk";
import { MATERIAL_CATEGORIES } from "@/lib/validation/material";
import { parseMaterialsCsv } from "@/lib/csv/materials";
import { parseLaborCsv } from "@/lib/csv/labor";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

export async function createMaterialAction(input: unknown) {
  const s = await session();
  const data = MaterialInputSchema.parse(input);
  const row = await createMaterial(s.firmId, data);
  revalidatePath("/dashboard/library");
  return { ok: true as const, row };
}

export async function updateMaterialAction(id: string, input: unknown) {
  const s = await session();
  z.string().uuid().parse(id);
  const data = MaterialInputSchema.parse(input);
  const row = await updateMaterial(s.firmId, id, data);
  if (!row) return { ok: false as const, error: "Not found or RLS denied." };
  revalidatePath("/dashboard/library");
  return { ok: true as const, row };
}

export async function deleteMaterialAction(id: string) {
  const s = await session();
  z.string().uuid().parse(id);
  const deleted = await deleteMaterial(s.firmId, id);
  revalidatePath("/dashboard/library");
  return { ok: deleted } as const;
}

export async function createLaborAction(input: unknown) {
  const s = await session();
  const data = LaborInputSchema.parse(input);
  const row = await createLabor(s.firmId, data);
  revalidatePath("/dashboard/library");
  return { ok: true as const, row };
}

export async function updateLaborAction(id: string, input: unknown) {
  const s = await session();
  z.string().uuid().parse(id);
  const data = LaborInputSchema.parse(input);
  const row = await updateLabor(s.firmId, id, data);
  if (!row) return { ok: false as const, error: "Not found or RLS denied." };
  revalidatePath("/dashboard/library");
  return { ok: true as const, row };
}

export async function deleteLaborAction(id: string) {
  const s = await session();
  z.string().uuid().parse(id);
  const deleted = await deleteLabor(s.firmId, id);
  revalidatePath("/dashboard/library");
  return { ok: deleted } as const;
}

/** CSV import — all-or-nothing. Returns errors if any row fails validation. */
export async function importMaterialsCsvAction(text: string) {
  const s = await session();
  const { rows, errors } = parseMaterialsCsv(text);
  if (errors.length > 0) return { ok: false as const, errors, imported: 0 };
  const imported = await createMaterialsBulk(s.firmId, rows);
  revalidatePath("/dashboard/library");
  return { ok: true as const, imported, errors: [] };
}

export async function importLaborCsvAction(text: string) {
  const s = await session();
  const { rows, errors } = parseLaborCsv(text);
  if (errors.length > 0) return { ok: false as const, errors, imported: 0 };
  const imported = await createLaborBulk(s.firmId, rows);
  revalidatePath("/dashboard/library");
  return { ok: true as const, imported, errors: [] };
}

// ─── Bulk actions (max 100 IDs per call, single tx) ────────────────────────

export async function bulkDeleteMaterialsAction(ids: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  try {
    const affected = await deleteMaterialsBulk(s.firmId, parsed.ids);
    revalidatePath("/dashboard/library");
    return { ok: true as const, affected };
  } catch (e) { return bulkFkOrDbError(e); }
}

export async function bulkSetMaterialsHdbAction(ids: unknown, hdbApproved: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  const flag = z.boolean().parse(hdbApproved);
  const affected = await bulkUpdateMaterialHdbApproved(s.firmId, parsed.ids, flag);
  revalidatePath("/dashboard/library");
  return { ok: true as const, affected };
}

export async function bulkSetMaterialsCategoryAction(ids: unknown, category: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  const cat = z.enum(MATERIAL_CATEGORIES as unknown as [string, ...string[]]).parse(category);
  const affected = await bulkUpdateMaterialCategory(s.firmId, parsed.ids, cat);
  revalidatePath("/dashboard/library");
  return { ok: true as const, affected };
}

export async function bulkDeleteLaborAction(ids: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  try {
    const affected = await deleteLaborBulk(s.firmId, parsed.ids);
    revalidatePath("/dashboard/library");
    return { ok: true as const, affected };
  } catch (e) { return bulkFkOrDbError(e); }
}
