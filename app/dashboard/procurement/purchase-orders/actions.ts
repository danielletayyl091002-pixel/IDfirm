"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import {
  createPurchaseOrder, createPoFromQuote, transitionPoStatus,
} from "@/lib/db/queries/purchase-orders";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

export async function createBlankPoAction(input: unknown) {
  const s = await session();
  const d = z.object({
    projectId: z.string().uuid(),
    vendorId: z.string().uuid(),
    lines: z.array(z.object({
      description: z.string().min(1),
      qty: z.number().int().positive(),
      unit: z.string().min(1),
      unitPriceCents: z.number().int().nonnegative(),
      totalCents: z.number().int().nonnegative(),
    })).min(1),
  }).parse(input);
  const res = await createPurchaseOrder(s.firmId, d);
  revalidatePath("/dashboard/procurement/purchase-orders");
  return { ok: true as const, ...res };
}

export async function createPoFromQuoteAction(input: unknown) {
  const s = await session();
  const d = z.object({
    quoteId: z.string().uuid(),
    vendorId: z.string().uuid(),
    lineIndices: z.array(z.number().int().nonnegative()).min(1),
  }).parse(input);
  const res = await createPoFromQuote(s.firmId, d);
  revalidatePath("/dashboard/procurement/purchase-orders");
  return { ok: true as const, ...res };
}

export async function transitionPoStatusAction(id: string, to: "sent" | "acknowledged" | "partial" | "fulfilled" | "cancelled") {
  const s = await session();
  z.string().uuid().parse(id);
  const res = await transitionPoStatus(s.firmId, id, to);
  revalidatePath(`/dashboard/procurement/purchase-orders/${id}`);
  revalidatePath("/dashboard/procurement/purchase-orders");
  return res;
}
