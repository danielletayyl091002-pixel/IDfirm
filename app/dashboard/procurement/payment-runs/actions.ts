"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { requirePermission } from "@/lib/auth/permissions";
import { createPaymentRun, executePaymentRun } from "@/lib/db/queries/payment-runs";

export async function createPaymentRunAction(input: unknown) {
  const s = await sessionWithRole();
  requirePermission(s, "PAYMENT_RUN_CREATE");
  const d = z.object({
    scheduledFor: z.string(),
    supplierInvoiceIds: z.array(z.string().uuid()).min(1),
  }).parse(input);
  const res = await createPaymentRun(s.firmId, { scheduledFor: new Date(d.scheduledFor), supplierInvoiceIds: d.supplierInvoiceIds });
  revalidatePath("/dashboard/procurement/payment-runs");
  return { ok: true as const, id: res.id, totalCents: res.totalCents };
}

export async function executePaymentRunAction(id: string) {
  const s = await sessionWithRole();
  requirePermission(s, "PAYMENT_RUN_EXECUTE");
  z.string().uuid().parse(id);
  const res = await executePaymentRun(s.firmId, id);
  revalidatePath(`/dashboard/procurement/payment-runs/${id}`);
  revalidatePath("/dashboard/procurement/payment-runs");
  return res;
}
