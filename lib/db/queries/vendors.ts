import { desc, eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { vendors } from "@/lib/db/schema";
import type { VendorInput, VendorRow } from "@/lib/validation/vendor";

function toRow(r: typeof vendors.$inferSelect): VendorRow {
  return {
    id: r.id, name: r.name, uen: r.uen, gstRegistered: r.gstRegistered,
    paymentTermsDays: r.paymentTermsDays, contactEmail: r.contactEmail,
    xeroContactId: r.xeroContactId,
    bankAccount: r.bankAccount, // dev plaintext; envelope-encrypt in Phase 3
    createdAt: r.createdAt.toISOString(),
  };
}

export async function listVendors(firmId: string): Promise<VendorRow[]> {
  return withFirm(firmId, async (tx) =>
    (await tx.select().from(vendors).orderBy(desc(vendors.createdAt))).map(toRow),
  );
}

export async function getVendor(firmId: string, id: string): Promise<VendorRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(vendors).where(eq(vendors.id, id));
    return r ? toRow(r) : null;
  });
}

export async function createVendor(firmId: string, input: VendorInput): Promise<VendorRow> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.insert(vendors).values({
      firmId,
      name: input.name,
      uen: input.uen ?? null,
      gstRegistered: input.gstRegistered,
      paymentTermsDays: input.paymentTermsDays,
      contactEmail: input.contactEmail ?? null,
      xeroContactId: input.xeroContactId ?? null,
      bankAccount: input.bankAccount ?? null,
    }).returning();
    return toRow(r!);
  });
}

export async function updateVendor(firmId: string, id: string, input: VendorInput): Promise<VendorRow | null> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.update(vendors).set({
      name: input.name,
      uen: input.uen ?? null,
      gstRegistered: input.gstRegistered,
      paymentTermsDays: input.paymentTermsDays,
      contactEmail: input.contactEmail ?? null,
      xeroContactId: input.xeroContactId ?? null,
      bankAccount: input.bankAccount ?? null,
      updatedAt: new Date(),
    }).where(eq(vendors.id, id)).returning();
    return r ? toRow(r) : null;
  });
}

export async function deleteVendor(firmId: string, id: string): Promise<boolean> {
  return withFirm(firmId, async (tx) => {
    const res = await tx.delete(vendors).where(eq(vendors.id, id)).returning({ id: vendors.id });
    return res.length > 0;
  });
}

export async function countVendors(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` }).from(vendors);
    return r?.n ?? 0;
  });
}
