"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { requirePermission } from "@/lib/auth/permissions";
import {
  cancelInvoice as qCancelInvoice,
  recordPartialPayment as qRecordPartial,
  markInvoicePaid as qMarkPaid,
} from "@/lib/db/queries/invoices";

const PaymentMetaSchema = z.object({
  paymentMethod: z.string().trim().max(50).nullable().optional(),
  paymentReference: z.string().trim().max(200).nullable().optional(),
});

export async function cancelInvoiceAction(invoiceId: string, reason: string) {
  const s = await sessionWithRole();
  requirePermission(s, "INVOICE_CANCEL");
  z.string().uuid().parse(invoiceId);
  const r = await qCancelInvoice(s.firmId, invoiceId, s.id, reason);
  revalidatePath("/dashboard/invoices");
  revalidatePath(`/dashboard/invoices/${invoiceId}`);
  return r;
}

export async function recordPartialPaymentAction(
  invoiceId: string, amountCents: number,
  meta: { paymentMethod?: string | null; paymentReference?: string | null } = {},
) {
  const s = await sessionWithRole();
  requirePermission(s, "INVOICE_EDIT");
  z.string().uuid().parse(invoiceId);
  z.number().int().positive().parse(amountCents);
  const parsed = PaymentMetaSchema.parse(meta);
  const r = await qRecordPartial(s.firmId, invoiceId, s.id, amountCents, parsed);
  revalidatePath("/dashboard/invoices");
  revalidatePath(`/dashboard/invoices/${invoiceId}`);
  return r;
}

export async function markInvoicePaidAction(
  invoiceId: string,
  meta: { paymentMethod?: string | null; paymentReference?: string | null } = {},
) {
  const s = await sessionWithRole();
  requirePermission(s, "INVOICE_EDIT");
  z.string().uuid().parse(invoiceId);
  const parsed = PaymentMetaSchema.parse(meta);
  const r = await qMarkPaid(s.firmId, invoiceId, s.id, parsed);
  revalidatePath("/dashboard/invoices");
  revalidatePath(`/dashboard/invoices/${invoiceId}`);
  return r;
}
