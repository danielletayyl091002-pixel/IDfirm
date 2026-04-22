"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { VendorInputSchema } from "@/lib/validation/vendor";
import { createVendor, updateVendor, deleteVendor, deleteVendorsBulk } from "@/lib/db/queries/vendors";
import { parseBulkIds, type BulkActionRes, bulkFkOrDbError } from "@/lib/validation/bulk";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

export async function createVendorAction(input: unknown) {
  const s = await session();
  const d = VendorInputSchema.parse(input);
  const row = await createVendor(s.firmId, d);
  revalidatePath("/dashboard/procurement/vendors");
  return { ok: true as const, row };
}

export async function updateVendorAction(id: string, input: unknown) {
  const s = await session();
  z.string().uuid().parse(id);
  const d = VendorInputSchema.parse(input);
  const row = await updateVendor(s.firmId, id, d);
  if (!row) return { ok: false as const, error: "not_found" };
  revalidatePath("/dashboard/procurement/vendors");
  return { ok: true as const, row };
}

export async function deleteVendorAction(id: string) {
  const s = await session();
  z.string().uuid().parse(id);
  const ok = await deleteVendor(s.firmId, id);
  revalidatePath("/dashboard/procurement/vendors");
  return { ok };
}

export async function bulkDeleteVendorsAction(ids: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  try {
    const affected = await deleteVendorsBulk(s.firmId, parsed.ids);
    revalidatePath("/dashboard/procurement/vendors");
    return { ok: true as const, affected };
  } catch (e) {
    return bulkFkOrDbError(e);
  }
}
