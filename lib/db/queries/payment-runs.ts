import { desc, eq, inArray } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { paymentRuns, paymentRunItems, supplierInvoices, events } from "@/lib/db/schema";

export async function listPaymentRuns(firmId: string) {
  return withFirm(firmId, (tx) =>
    tx.select().from(paymentRuns).orderBy(desc(paymentRuns.createdAt)),
  );
}

export async function createPaymentRun(firmId: string, opts: {
  scheduledFor: Date;
  supplierInvoiceIds: string[];
}): Promise<{ id: string; totalCents: number }> {
  return withFirm(firmId, async (tx) => {
    const sis = await tx.select().from(supplierInvoices).where(inArray(supplierInvoices.id, opts.supplierInvoiceIds));
    const total = sis.reduce((s, r) => s + r.totalCents, 0);
    const [pr] = await tx.insert(paymentRuns).values({
      firmId, scheduledFor: opts.scheduledFor, status: "draft", totalCents: total,
    }).returning();
    if (sis.length > 0) {
      await tx.insert(paymentRunItems).values(sis.map((s) => ({
        firmId, paymentRunId: pr!.id, supplierInvoiceId: s.id,
        amountCents: s.totalCents, status: "pending" as const,
      })));
    }
    await tx.insert(events).values({
      firmId, name: "payment_run.created",
      subjectType: "payment_run", subjectId: pr!.id,
      payload: { totalCents: total, count: sis.length },
    });
    return { id: pr!.id, totalCents: total };
  });
}

export async function executePaymentRun(firmId: string, id: string): Promise<{ ok: true; marked: number } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [pr] = await tx.select().from(paymentRuns).where(eq(paymentRuns.id, id));
    if (!pr) return { ok: false as const, error: "not_found" };
    if (pr.status !== "draft" && pr.status !== "scheduled") return { ok: false as const, error: "wrong_status" };
    const items = await tx.select().from(paymentRunItems).where(eq(paymentRunItems.paymentRunId, id));
    const siIds = items.map((i) => i.supplierInvoiceId);
    if (siIds.length === 0) return { ok: false as const, error: "no_items" };
    await tx.update(supplierInvoices).set({
      status: "paid", updatedAt: new Date(),
    }).where(inArray(supplierInvoices.id, siIds));
    await tx.update(paymentRunItems).set({ status: "paid" }).where(eq(paymentRunItems.paymentRunId, id));
    await tx.update(paymentRuns).set({ status: "completed", updatedAt: new Date() }).where(eq(paymentRuns.id, id));
    await tx.insert(events).values({
      firmId, name: "payment_run.executed",
      subjectType: "payment_run", subjectId: id,
      payload: { marked: siIds.length, method: "manual" },
    });
    return { ok: true as const, marked: siIds.length };
  });
}
