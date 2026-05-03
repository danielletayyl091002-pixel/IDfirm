import { and, asc, desc, eq, ilike, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { quotes, quoteLineItems, projects, leads, materialItems, agentRuns, events } from "@/lib/db/schema";
import { quoteTotals } from "@/lib/finance/gst";
import { computeMargin, revalidateMargin } from "@/lib/finance/margin";
import { z } from "zod";
import { QuotationOutputSchema } from "@/lib/agents/quotation/schema";
import { encodeCursor, decodeCursor, PAGE_SIZE, type Cursor } from "@/lib/validation/pagination";

export const QuoteLineUpdateSchema = z.array(z.object({
  position: z.number().int().min(1),
  category: z.string().min(1),
  description: z.string().min(1),
  qty: z.number().int().positive(),
  unit: z.string().min(1),
  unitPriceCents: z.number().int().nonnegative(),
  totalCents: z.number().int().nonnegative(),
  sourceMaterialId: z.string().uuid().nullable(),
  reasoning: z.string().nullable(),
  confidenceScoreBps: z.number().int().min(0).max(10_000).nullable(),
}));

export type QuoteSort =
  | "created_at:desc" | "created_at:asc"
  | "total:desc"      | "total:asc"
  | "status:asc"      | "status:desc";

export type QuoteListParams = {
  firmId: string;
  search?: string;
  sort?: QuoteSort;
  cursor?: string | null;
};

export async function listQuotes(firmId: string): Promise<Awaited<ReturnType<typeof listQuotesPaged>>["rows"]>;
export async function listQuotes(p: QuoteListParams): Promise<Awaited<ReturnType<typeof listQuotesPaged>>>;
export async function listQuotes(arg: string | QuoteListParams) {
  if (typeof arg === "string") {
    const { rows } = await listQuotesPaged({ firmId: arg });
    return rows;
  }
  return listQuotesPaged(arg);
}

async function listQuotesPaged(p: QuoteListParams) {
  return withFirm(p.firmId, async (tx) => {
    const sort: QuoteSort = p.sort ?? "created_at:desc";
    const isDefaultSort = sort === "created_at:desc";
    const cursor = decodeCursor(p.cursor ?? null);

    const filters = [
      p.search ? ilike(projects.name, `%${p.search}%`) : undefined,
      isDefaultSort && cursor
        ? dsql`(${quotes.createdAt}, ${quotes.id}) < (${new Date(cursor.createdAt)}, ${cursor.id})`
        : undefined,
    ].filter(Boolean);

    const orderBy = (() => {
      switch (sort) {
        case "created_at:asc":  return [asc(quotes.createdAt),  asc(quotes.id)];
        case "total:desc":      return [desc(quotes.totalCents), desc(quotes.id)];
        case "total:asc":       return [asc(quotes.totalCents),  asc(quotes.id)];
        case "status:asc":      return [asc(quotes.status),      desc(quotes.createdAt)];
        case "status:desc":     return [desc(quotes.status),     desc(quotes.createdAt)];
        case "created_at:desc":
        default:                return [desc(quotes.createdAt), desc(quotes.id)];
      }
    })();

    const rows = await tx.select({
      id: quotes.id,
      projectId: quotes.projectId,
      projectName: projects.name,
      version: quotes.version,
      status: quotes.status,
      subtotalCents: quotes.subtotalCents,
      gstCents: quotes.gstCents,
      totalCents: quotes.totalCents,
      marginPctBps: quotes.marginPctBps,
      generatedByAgent: quotes.generatedByAgent,
      createdAt: quotes.createdAt,
    }).from(quotes).innerJoin(projects, eq(projects.id, quotes.projectId))
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(...orderBy)
      .limit(PAGE_SIZE + 1);

    const page = rows.slice(0, PAGE_SIZE);
    const nextCursorObj: Cursor | null = isDefaultSort && rows.length > PAGE_SIZE
      ? { createdAt: page[page.length - 1]!.createdAt.toISOString(), id: page[page.length - 1]!.id }
      : null;

    return {
      rows: page,
      nextCursor: nextCursorObj ? encodeCursor(nextCursorObj) : null,
    };
  });
}

export async function getQuoteWithLines(firmId: string, id: string) {
  return withFirm(firmId, async (tx) => {
    const [q] = await tx.select().from(quotes).where(eq(quotes.id, id));
    if (!q) return null;
    const lines = await tx.select().from(quoteLineItems).where(eq(quoteLineItems.quoteId, id))
      .orderBy(quoteLineItems.position);
    return { quote: q, lines };
  });
}

/**
 * Fetches everything the agent needs for a lead: lead context, full
 * library (materials + labor). Does NOT run the agent.
 */
export async function loadQuotationContext(firmId: string, leadId: string) {
  return withFirm(firmId, async (tx) => {
    const [lead] = await tx.select().from(leads).where(eq(leads.id, leadId));
    if (!lead) return null;
    const mats = await tx.select().from(materialItems);
    // Labor is queried without a join — the agent handles picking one.
    return { lead, mats };
  });
}

/**
 * Duplicate check: at most one agent-draft per (firm, project).
 * Belt-and-suspenders with the unique partial index — index enforces the
 * invariant; this returns a friendly message before Postgres raises.
 */
export async function hasOpenAgentDraft(firmId: string, projectId: string): Promise<boolean> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select({ id: quotes.id }).from(quotes).where(and(
      eq(quotes.projectId, projectId),
      eq(quotes.status, "draft"),
      eq(quotes.generatedByAgent, true),
    ));
    return !!row;
  });
}

export async function insertAgentDraft(firmId: string, projectId: string, agentRunId: string | null, output: z.infer<typeof QuotationOutputSchema>) {
  if (await hasOpenAgentDraft(firmId, projectId)) {
    throw new Error("duplicate_draft: an agent-generated draft already exists for this project");
  }
  return withFirm(firmId, async (tx) => {
    const totals = quoteTotals(output.lines.map((l) => ({ qty: l.qty, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents })));
    const margin = computeMargin(output.lines.map((l) => ({ qty: l.qty, unitPriceCents: l.unitPriceCents, unitCostCents: 0 })));
    const [q] = await tx.insert(quotes).values({
      firmId,
      projectId,
      status: "draft",
      generatedByAgent: true,
      agentRunId,
      subtotalCents: totals.subtotalCents,
      gstCents: totals.gstCents,
      totalCents: totals.totalCents,
      marginPctBps: margin.marginPctBps,
    }).returning();
    await tx.insert(quoteLineItems).values(output.lines.map((l) => ({
      firmId,
      quoteId: q!.id,
      position: l.position,
      category: l.category,
      description: l.description,
      qty: l.qty,
      unit: l.unit,
      unitPriceCents: l.unitPriceCents,
      totalCents: l.totalCents,
      sourceMaterialId: l.sourceMaterialId,
      reasoning: l.reasoning,
      confidenceScoreBps: l.confidenceScoreBps,
    })));
    return q!;
  });
}

/**
 * Server-side revalidation on save: recompute margin and subtotal/GST
 * from trusted costs (material library) and reject if client-supplied
 * margin drifts. Updates quote + lines atomically.
 */
export async function saveQuoteLines(firmId: string, quoteId: string, clientLines: unknown, clientMarginBps: number): Promise<{ ok: true } | { ok: false; error: string; serverMarginBps?: number }> {
  const lines = QuoteLineUpdateSchema.parse(clientLines);
  return withFirm(firmId, async (tx) => {
    // Freeze: draft-only editable.
    const [current] = await tx.select({ status: quotes.status }).from(quotes).where(eq(quotes.id, quoteId));
    if (!current) return { ok: false, error: "not_found" };
    if (current.status !== "draft") return { ok: false, error: `status_frozen:${current.status}` };
    // Resolve cost basis for each line from material library.
    const matIds = lines.map((l) => l.sourceMaterialId).filter((x): x is string => !!x);
    const mats = matIds.length > 0
      ? await tx.select({ id: materialItems.id, unitCostCents: materialItems.unitCostCents }).from(materialItems)
          .where(dsql`${materialItems.id} = ANY(${matIds}::uuid[])`)
      : [];
    const costIx = new Map(mats.map((m) => [m.id, m.unitCostCents]));

    const basis = lines.map((l) => ({
      qty: l.qty,
      unitPriceCents: l.unitPriceCents,
      unitCostCents: l.sourceMaterialId ? costIx.get(l.sourceMaterialId) ?? 0 : 0,
    }));
    const { ok, serverMarginBps } = revalidateMargin(basis, clientMarginBps);
    if (!ok) return { ok: false, error: "margin_mismatch", serverMarginBps };

    const totals = quoteTotals(lines.map((l) => ({ qty: l.qty, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents })));
    if (totals.lineErrors.length > 0) {
      return { ok: false, error: `line_totals_invalid: ${totals.lineErrors.map((e) => `#${e.index}`).join(",")}` };
    }

    await tx.delete(quoteLineItems).where(eq(quoteLineItems.quoteId, quoteId));
    await tx.insert(quoteLineItems).values(lines.map((l) => ({
      firmId, quoteId,
      position: l.position,
      category: l.category,
      description: l.description,
      qty: l.qty,
      unit: l.unit,
      unitPriceCents: l.unitPriceCents,
      totalCents: l.totalCents,
      sourceMaterialId: l.sourceMaterialId,
      reasoning: l.reasoning,
      confidenceScoreBps: l.confidenceScoreBps,
    })));

    await tx.update(quotes).set({
      subtotalCents: totals.subtotalCents,
      gstCents: totals.gstCents,
      totalCents: totals.totalCents,
      marginPctBps: serverMarginBps,
      updatedAt: new Date(),
    }).where(eq(quotes.id, quoteId));

    return { ok: true as const };
  });
}

export async function markQuoteAsSent(firmId: string, quoteId: string, ttlDays = 30): Promise<{ ok: true; token: string; expiresAt: Date } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [current] = await tx.select().from(quotes).where(eq(quotes.id, quoteId));
    if (!current) return { ok: false, error: "not_found" };
    if (current.status !== "draft") return { ok: false, error: `status_frozen:${current.status}` };
    const { randomBytes } = await import("node:crypto");
    const token = randomBytes(32).toString("base64url");
    const sentAt = new Date();
    const expiresAt = new Date(sentAt.getTime() + ttlDays * 24 * 60 * 60 * 1000);
    await tx.update(quotes).set({
      status: "sent", portalToken: token, portalTokenExpiresAt: expiresAt, sentAt, updatedAt: new Date(),
    }).where(eq(quotes.id, quoteId));
    return { ok: true as const, token, expiresAt };
  });
}

export async function markDesignerViewed(firmId: string, quoteId: string) {
  return withFirm(firmId, async (tx) => {
    await tx.update(quotes).set({ lastDesignerViewedAt: new Date() }).where(eq(quotes.id, quoteId));
  });
}

export async function createAgentRunRecord(firmId: string, agentName: string, input: unknown) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.insert(agentRuns).values({ firmId, agentName, input: input as Record<string, unknown> }).returning();
    return r!;
  });
}

// ─── Out-of-portal status transitions (gap-hunt slice 4) ──────────────────
// The portal flow handles status='accepted' on its own (lib/db/queries/portal.ts).
// These helpers cover the case where the designer hears back outside the
// portal — phone, email reply, in-person — and wants to log the outcome.

/** Designer marks a sent quote as accepted (heard back outside the portal). */
export async function markQuoteAccepted(
  firmId: string, quoteId: string, actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [current] = await tx.select().from(quotes).where(eq(quotes.id, quoteId));
    if (!current) return { ok: false as const, error: "not_found" };
    if (current.status !== "sent" && current.status !== "viewed") {
      return { ok: false as const, error: `status_not_accepting:${current.status}` };
    }
    await tx.update(quotes).set({
      status: "accepted", acceptedAt: new Date(), updatedAt: new Date(),
    }).where(eq(quotes.id, quoteId));
    await tx.insert(events).values({
      firmId, name: "quote.marked_accepted",
      subjectType: "quote", subjectId: quoteId, actorUserId,
      payload: { source: "designer_out_of_portal", priorStatus: current.status },
    });
    return { ok: true as const };
  });
}

/** Designer marks a sent/viewed quote as rejected (heard back outside the portal). */
export async function markQuoteRejected(
  firmId: string, quoteId: string, actorUserId: string, reason?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [current] = await tx.select().from(quotes).where(eq(quotes.id, quoteId));
    if (!current) return { ok: false as const, error: "not_found" };
    if (current.status !== "sent" && current.status !== "viewed") {
      return { ok: false as const, error: `status_not_rejecting:${current.status}` };
    }
    await tx.update(quotes).set({
      status: "rejected", updatedAt: new Date(),
    }).where(eq(quotes.id, quoteId));
    await tx.insert(events).values({
      firmId, name: "quote.marked_rejected",
      subjectType: "quote", subjectId: quoteId, actorUserId,
      payload: { source: "designer_out_of_portal", priorStatus: current.status, reason: reason ?? null },
    });
    return { ok: true as const };
  });
}

/**
 * Reopen a rejected/expired quote back to draft so the designer can revise
 * and re-send. Clears the portal token + sentAt so the URL is invalidated.
 */
export async function reopenQuote(
  firmId: string, quoteId: string, actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [current] = await tx.select().from(quotes).where(eq(quotes.id, quoteId));
    if (!current) return { ok: false as const, error: "not_found" };
    if (current.status !== "rejected" && current.status !== "expired") {
      return { ok: false as const, error: `status_not_reopenable:${current.status}` };
    }
    await tx.update(quotes).set({
      status: "draft", portalToken: null, portalTokenExpiresAt: null,
      sentAt: null, updatedAt: new Date(),
    }).where(eq(quotes.id, quoteId));
    await tx.insert(events).values({
      firmId, name: "quote.reopened",
      subjectType: "quote", subjectId: quoteId, actorUserId,
      payload: { priorStatus: current.status },
    });
    return { ok: true as const };
  });
}
