"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { checkRate } from "@/lib/rate-limit";
import { recordClientEvent, acceptQuoteByToken, signContractByToken } from "@/lib/db/queries/portal";

function clientIp(h: Headers): string {
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
}

export async function commentAction(token: string, body: string) {
  z.string().min(1).max(4000).parse(body);
  const h = await headers();
  const rl = checkRate(`portal:${token}:comment`, 20, 60 * 60 * 1000);
  if (!rl.allowed) return { ok: false as const, code: "rate_limited" as const };
  return recordClientEvent(token, "commented", { body, ip: clientIp(h) });
}

export async function requestChangesAction(token: string, body: string) {
  z.string().min(1).max(4000).parse(body);
  const h = await headers();
  const rl = checkRate(`portal:${token}:changes`, 5, 60 * 60 * 1000);
  if (!rl.allowed) return { ok: false as const, code: "rate_limited" as const };
  return recordClientEvent(token, "rejected", { body, ip: clientIp(h) });
}

export async function acceptAction(token: string) {
  const rl = checkRate(`portal:${token}:accept`, 3, 60 * 60 * 1000);
  if (!rl.allowed) return { ok: false as const, code: "rate_limited" as const };
  return acceptQuoteByToken(token);
}

export async function signAction(token: string, signedByName: string) {
  z.string().min(2).max(120).parse(signedByName);
  const h = await headers();
  const rl = checkRate(`portal:${token}:sign`, 3, 60 * 60 * 1000);
  if (!rl.allowed) return { ok: false as const, code: "rate_limited" as const };
  return signContractByToken(token, signedByName, clientIp(h));
}
