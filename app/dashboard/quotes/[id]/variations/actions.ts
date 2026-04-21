"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { createVariation, seedVariationFromParent } from "@/lib/db/queries/variations";

async function session() { const s = await getDevSession(); if (!s) throw new Error("unauth"); return s; }

export async function createVariationAction(parentQuoteId: string, seedFromParent = false) {
  const s = await session();
  z.string().uuid().parse(parentQuoteId);
  const { id } = await createVariation(s.firmId, parentQuoteId, s.userId);
  if (seedFromParent) await seedVariationFromParent(s.firmId, id);
  revalidatePath(`/dashboard/quotes/${parentQuoteId}/variations`);
  revalidatePath(`/dashboard/quotes/${id}`);
  return { ok: true as const, id };
}
