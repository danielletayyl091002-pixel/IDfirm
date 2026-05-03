"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { requirePermission } from "@/lib/auth/permissions";
import { runQuotationAgent } from "@/lib/agents/quotation";
import {
  createAgentRunRecord,
  insertAgentDraft,
  hasOpenAgentDraft,
  loadQuotationContext,
  saveQuoteLines,
  markQuoteAsSent,
  markDesignerViewed,
  markQuoteAccepted,
  markQuoteRejected,
  reopenQuote,
} from "@/lib/db/queries/quotes";
import { withFirm } from "@/lib/db/client";
import { projects, leads, clients, agentRuns, type PropertyCategory } from "@/lib/db/schema";
import { legacyPropertyType, categoryLabels } from "@/lib/property/classification";
import { eq } from "drizzle-orm";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

/**
 * Runs the quotation agent for a given qualified lead. Caller is a
 * dashboard action — it doesn't stream; the agent runs synchronously
 * within the request. If ANTHROPIC_API_KEY is missing, we never dispatch.
 */
export async function generateQuoteFromLeadAction(leadId: string) {
  const s = await session();
  z.string().uuid().parse(leadId);

  const ctx = await loadQuotationContext(s.firmId, leadId);
  if (!ctx) return { ok: false as const, code: "lead_not_found" as const };

  // Materialise a project for this lead if none exists (minimal shim).
  const projectId = await withFirm(s.firmId, async (tx) => {
    const [existing] = await tx.select().from(projects).where(eq(projects.leadId, leadId));
    if (existing) return existing.id;
    // Need a client for the project — create one from lead raw_input.
    const rawName = (ctx.lead.rawInput as Record<string, unknown>)?.name as string | undefined;
    const rawEmail = (ctx.lead.rawInput as Record<string, unknown>)?.email as string | undefined;
    const [c] = await tx.insert(clients).values({
      firmId: s.firmId,
      name: rawName ?? "Unknown",
      email: rawEmail ?? null,
    }).returning();
    const [p] = await tx.insert(projects).values({
      firmId: s.firmId,
      clientId: c!.id,
      leadId,
      name: `${rawName ?? "Project"} – ${categoryLabels[ctx.lead.propertyCategory as PropertyCategory] ?? "project"}`,
    }).returning();
    return p!.id;
  });

  if (await hasOpenAgentDraft(s.firmId, projectId)) {
    return { ok: false as const, code: "duplicate_draft" as const };
  }

  const run = await createAgentRunRecord(s.firmId, "quotation", { leadId, projectId });
  const agentResult = await runQuotationAgent({
    input: {
      leadId,
      firmId: s.firmId,
      scopeSummary: ctx.lead.scopeSummary ?? "",
      propertyType: legacyPropertyType(ctx.lead.propertyCategory as PropertyCategory),
      budgetMinCents: ctx.lead.budgetBandMinCents,
      budgetMaxCents: ctx.lead.budgetBandMaxCents,
      libraryMaterials: ctx.mats.map((m) => ({
        id: m.id, category: m.category, sku: m.sku, description: m.description,
        unit: m.unit, unitCostCents: m.unitCostCents, markupPctBps: m.markupPctBps,
        hdbApproved: m.hdbApproved,
      })),
      laborRates: [], // Labor injected separately in Phase 2.
      similarQuoteHints: [],
    },
  });

  if (!agentResult.ok) {
    await withFirm(s.firmId, async (tx) => {
      await tx.update(agentRuns).set({
        output: { error: agentResult.message, code: agentResult.code } as Record<string, unknown>,
        needsHumanReview: true,
      }).where(eq(agentRuns.id, run.id));
    });
    return { ok: false as const, code: agentResult.code, message: agentResult.message };
  }

  // Write agent output to quotes/quote_line_items atomically.
  // post-process has already validated structurally; insertAgentDraft
  // re-runs the duplicate check before committing.
  const draft = await insertAgentDraft(s.firmId, projectId, run.id, {
    lines: agentResult.output.lines as unknown as Parameters<typeof insertAgentDraft>[3]["lines"],
    notes: agentResult.output.notes,
    confidenceScoreBps: agentResult.output.confidenceScoreBps,
    needsHumanReview: agentResult.output.needsHumanReview,
  });

  await withFirm(s.firmId, async (tx) => {
    await tx.update(agentRuns).set({
      output: agentResult.output as Record<string, unknown>,
      tokensUsed: agentResult.tokensUsed,
      durationMs: agentResult.durationMs,
      confidenceScoreBps: agentResult.output.confidenceScoreBps,
      needsHumanReview: agentResult.output.needsHumanReview,
    }).where(eq(agentRuns.id, run.id));
  });

  revalidatePath("/dashboard/quotes");
  return { ok: true as const, quoteId: draft.id };
}

export async function saveQuoteLinesAction(quoteId: string, lines: unknown, marginPctBps: number) {
  const s = await session();
  z.string().uuid().parse(quoteId);
  const res = await saveQuoteLines(s.firmId, quoteId, lines, marginPctBps);
  revalidatePath(`/dashboard/quotes/${quoteId}`);
  return res;
}

export async function markQuoteAsSentAction(quoteId: string) {
  const s = await sessionWithRole();
  requirePermission(s, "QUOTE_SEND");
  z.string().uuid().parse(quoteId);
  const res = await markQuoteAsSent(s.firmId, quoteId, 30);
  revalidatePath(`/dashboard/quotes/${quoteId}`);
  revalidatePath(`/dashboard/quotes`);
  return res;
}

export async function markDesignerViewedAction(quoteId: string) {
  const s = await session();
  z.string().uuid().parse(quoteId);
  await markDesignerViewed(s.firmId, quoteId);
}

// ─── Out-of-portal status transitions (gap-hunt slice 4) ──────────────────

export async function markQuoteAcceptedAction(quoteId: string) {
  const s = await sessionWithRole();
  requirePermission(s, "QUOTE_SEND"); // same gate as mark-sent (designer-action class)
  z.string().uuid().parse(quoteId);
  const res = await markQuoteAccepted(s.firmId, quoteId, s.id);
  revalidatePath(`/dashboard/quotes/${quoteId}`);
  revalidatePath(`/dashboard/quotes`);
  return res;
}

export async function markQuoteRejectedAction(quoteId: string, reason?: string) {
  const s = await sessionWithRole();
  requirePermission(s, "QUOTE_SEND");
  z.string().uuid().parse(quoteId);
  const trimmed = reason?.trim().slice(0, 500) || undefined;
  const res = await markQuoteRejected(s.firmId, quoteId, s.id, trimmed);
  revalidatePath(`/dashboard/quotes/${quoteId}`);
  revalidatePath(`/dashboard/quotes`);
  return res;
}

export async function reopenQuoteAction(quoteId: string) {
  const s = await sessionWithRole();
  requirePermission(s, "QUOTE_EDIT_ANY"); // reopen invalidates portal token; tighter gate
  z.string().uuid().parse(quoteId);
  const res = await reopenQuote(s.firmId, quoteId, s.id);
  revalidatePath(`/dashboard/quotes/${quoteId}`);
  revalidatePath(`/dashboard/quotes`);
  return res;
}
