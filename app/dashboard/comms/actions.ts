"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { sendOutboundMessage, updateCommStatus, bulkMarkCommsRead, bulkUpdateOutboundCommsStatus } from "@/lib/db/queries/comms";
import { parseBulkIds, type BulkActionRes } from "@/lib/validation/bulk";

async function session() { const s = await getDevSession(); if (!s) throw new Error("unauthenticated"); return s; }

export async function sendOutboundAction(input: unknown) {
  const s = await session();
  const d = z.object({
    clientId: z.string().uuid(),
    channel: z.enum(["email", "whatsapp", "sms", "phone_note"]),
    subject: z.string().max(200).nullable().optional(),
    body: z.string().min(1).max(20_000),
    related: z.object({ kind: z.enum(["quote", "contract", "invoice"]), id: z.string().uuid() }).nullable().optional(),
    projectId: z.string().uuid().nullable().optional(),
  }).parse(input);
  const res = await sendOutboundMessage(s.firmId, d);
  revalidatePath("/dashboard/comms");
  return { ok: true as const, ...res };
}

export async function setCommStatusAction(id: string, status: "queued" | "sent" | "failed" | "delivered" | "read") {
  const s = await session();
  z.string().uuid().parse(id);
  await updateCommStatus(s.firmId, id, status);
  revalidatePath(`/dashboard/comms/${id}`);
  revalidatePath("/dashboard/comms");
  return { ok: true as const };
}

export async function bulkMarkCommsReadAction(ids: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  const affected = await bulkMarkCommsRead(s.firmId, parsed.ids);
  revalidatePath("/dashboard/comms");
  return { ok: true as const, affected };
}

export async function bulkSetOutboundStatusAction(ids: unknown, status: unknown): Promise<BulkActionRes> {
  const s = await session();
  const parsed = parseBulkIds(ids);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, details: parsed.details };
  const st = z.enum(["queued", "sent", "failed", "delivered"]).parse(status);
  const affected = await bulkUpdateOutboundCommsStatus(s.firmId, parsed.ids, st);
  revalidatePath("/dashboard/comms");
  return { ok: true as const, affected };
}
