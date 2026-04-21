"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { createGrn, recomputePoStatusFromGrns } from "@/lib/db/queries/purchase-orders";

async function session() { const s = await getDevSession(); if (!s) throw new Error("Not authenticated"); return s; }

export async function createGrnAction(input: unknown) {
  const s = await session();
  const d = z.object({
    poId: z.string().uuid(),
    conditionNotes: z.string().max(2000).optional(),
    lines: z.array(z.object({
      poLineId: z.string().uuid(),
      qtyReceived: z.number().int().min(0),
      condition: z.enum(["ok", "damaged", "short", "over"]),
    })).min(1),
  }).parse(input);
  const filtered = d.lines.filter((l) => l.qtyReceived > 0);
  if (filtered.length === 0) return { ok: false as const, error: "no_lines" };
  const res = await createGrn(s.firmId, {
    poId: d.poId, conditionNotes: d.conditionNotes,
    lines: filtered, receivedByUserId: s.userId,
  });
  await recomputePoStatusFromGrns(s.firmId, d.poId);
  revalidatePath("/dashboard/procurement/goods-received");
  revalidatePath(`/dashboard/procurement/purchase-orders/${d.poId}`);
  return { ok: true as const, id: res.id };
}
