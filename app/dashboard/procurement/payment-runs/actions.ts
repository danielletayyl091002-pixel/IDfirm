"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { createPaymentRun, executePaymentRun } from "@/lib/db/queries/payment-runs";

async function session() { const s = await getDevSession(); if (!s) throw new Error("Not authenticated"); return s; }

export async function createPaymentRunAction(input: unknown) {
  const s = await session();
  const d = z.object({
    scheduledFor: z.string(),
    supplierInvoiceIds: z.array(z.string().uuid()).min(1),
  }).parse(input);
  const res = await createPaymentRun(s.firmId, { scheduledFor: new Date(d.scheduledFor), supplierInvoiceIds: d.supplierInvoiceIds });
  revalidatePath("/dashboard/procurement/payment-runs");
  return { ok: true as const, id: res.id, totalCents: res.totalCents };
}

export async function executePaymentRunAction(id: string) {
  const s = await session();
  z.string().uuid().parse(id);
  const res = await executePaymentRun(s.firmId, id);
  revalidatePath(`/dashboard/procurement/payment-runs/${id}`);
  revalidatePath("/dashboard/procurement/payment-runs");
  return res;
}
