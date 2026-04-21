"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LeadIntakeSchema } from "@/lib/validation/lead";
import { findFirmBySlug, submitLead } from "@/lib/db/queries/leads";
import { checkRate } from "@/lib/rate-limit";

export type IntakeResult =
  | { ok: true; leadId: string }
  | { ok: false; code: "firm_not_found" | "honeypot" | "rate_limited" | "validation"; issues?: { path: string; message: string }[]; retryAfterMs?: number };

export async function submitLeadAction(slug: string, input: unknown): Promise<IntakeResult> {
  const firm = await findFirmBySlug(slug);
  if (!firm) return { ok: false, code: "firm_not_found" };

  const parsed = LeadIntakeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }

  // Honeypot (belt-and-suspenders — LeadIntakeSchema enforces empty already).
  if (parsed.data.website && parsed.data.website.length > 0) {
    return { ok: false, code: "honeypot" };
  }

  // Per-IP rate limit: 5 submissions per hour.
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
  const key = `intake:${firm.id}:${ip}`;
  const { allowed, retryAfterMs } = checkRate(key, 5, 60 * 60 * 1000);
  if (!allowed) return { ok: false, code: "rate_limited", retryAfterMs };

  const { id } = await submitLead(firm.id, parsed.data);
  redirect(`/intake/${slug}/success?leadId=${id}`);
}
