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
  updateMaterial,
} from "@/lib/db/queries/materials";
import {
  createLabor,
  createLaborBulk,
  deleteLabor,
  updateLabor,
} from "@/lib/db/queries/labor";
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
