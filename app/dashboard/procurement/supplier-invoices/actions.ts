"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { createSupplierInvoice, setManualMatch, approveSupplierInvoice } from "@/lib/db/queries/supplier-invoices";

async function session() { const s = await getDevSession(); if (!s) throw new Error("Not authenticated"); return s; }

export async function createSupplierInvoiceAction(input: unknown) {
  const s = await session();
  const d = z.object({
    vendorId: z.string().uuid(),
    poId: z.string().uuid().nullable(),
    invoiceNumber: z.string().min(1).max(80),
    invoiceDate: z.string(),
    totalCents: z.number().int().nonnegative(),
    gstCents: z.number().int().nonnegative(),
    sourceDocumentId: z.string().uuid().nullable().optional(),
    lines: z.array(z.object({
      description: z.string().min(1),
      qty: z.number().int().positive(),
      unit: z.string().min(1),
      unitPriceCents: z.number().int().nonnegative(),
      totalCents: z.number().int().nonnegative(),
    })),
  }).parse(input);
  const res = await createSupplierInvoice(s.firmId, {
    ...d, invoiceDate: new Date(d.invoiceDate),
    sourceDocumentId: d.sourceDocumentId ?? null,
  });
  revalidatePath("/dashboard/procurement/supplier-invoices");
  return { ok: true as const, id: res.id };
}

export async function saveManualMatchAction(id: string, match: unknown, status: "matched" | "discrepancy" | "matching") {
  const s = await session();
  z.string().uuid().parse(id);
  await setManualMatch(s.firmId, id, match as Record<string, unknown>, status);
  revalidatePath(`/dashboard/procurement/supplier-invoices/${id}`);
  return { ok: true as const };
}

export async function approveSupplierInvoiceAction(id: string, reason?: string) {
  const s = await session();
  z.string().uuid().parse(id);
  const res = await approveSupplierInvoice(s.firmId, id, reason);
  revalidatePath(`/dashboard/procurement/supplier-invoices/${id}`);
  return res;
}
