/**
 * Public portal queries. No session — identity is the opaque token.
 *
 * getQuoteByToken() runs as neondb_owner (BYPASSRLS) because no
 * current_firm_id() is set yet; the token IS authorization. All subsequent
 * writes go through withFirm() so RLS is back in force.
 */

import { sql as dsql, eq, and } from "drizzle-orm";
import { db, withFirm } from "@/lib/db/client";
import { quotes, quoteLineItems, clients, projects, firms, clientPortalEvents, contracts, events as eventsTable, invoices } from "@/lib/db/schema";
import { computeDeposit, roundHalfUp } from "@/lib/finance/rounding";
import { allocateInvoiceNumber } from "./number-sequence";

export type PortalLookupError =
  | { ok: false; code: "not_found" }
  | { ok: false; code: "expired" }
  | { ok: false; code: "not_viewable" };

export type PortalView = {
  ok: true;
  firm: { id: string; name: string; uen: string | null; casetrustRegistered: boolean; casetrustNumber: string | null };
  project: { id: string; name: string; address: string | null };
  client: { id: string; name: string; email: string | null; phone: string | null; address: string | null };
  quote: {
    id: string; version: number; status: "sent" | "accepted" | "rejected" | "expired";
    subtotalCents: number; gstCents: number; totalCents: number; marginPctBps: number;
    sentAt: Date | null; acceptedAt: Date | null;
  };
  lines: { position: number; category: string; description: string; qty: number; unit: string; unitPriceCents: number; totalCents: number }[];
};

export async function getQuoteByToken(token: string): Promise<PortalLookupError | PortalView> {
  const [quote] = await db.select().from(quotes).where(eq(quotes.portalToken, token));
  if (!quote) return { ok: false, code: "not_found" };
  if (quote.status === "draft") return { ok: false, code: "not_found" };
  if (quote.status !== "sent" && quote.status !== "accepted") return { ok: false, code: "not_viewable" };
  if (quote.portalTokenExpiresAt && quote.portalTokenExpiresAt.getTime() < Date.now()) return { ok: false, code: "expired" };

  const [firm] = await db.select().from(firms).where(eq(firms.id, quote.firmId));
  if (!firm) return { ok: false, code: "not_found" };
  const [project] = await db.select().from(projects).where(eq(projects.id, quote.projectId));
  if (!project) return { ok: false, code: "not_found" };
  const [client] = await db.select().from(clients).where(eq(clients.id, project.clientId));
  if (!client) return { ok: false, code: "not_found" };
  const lines = await db.select().from(quoteLineItems).where(eq(quoteLineItems.quoteId, quote.id)).orderBy(quoteLineItems.position);

  return {
    ok: true,
    firm: { id: firm.id, name: firm.name, uen: firm.uen, casetrustRegistered: firm.casetrustRegistered, casetrustNumber: firm.casetrustNumber },
    project: { id: project.id, name: project.name, address: project.propertyAddress },
    client: { id: client.id, name: client.name, email: client.email, phone: client.phone, address: client.address },
    quote: {
      id: quote.id, version: quote.version, status: quote.status as PortalView["quote"]["status"],
      subtotalCents: quote.subtotalCents, gstCents: quote.gstCents, totalCents: quote.totalCents, marginPctBps: quote.marginPctBps,
      sentAt: quote.sentAt, acceptedAt: quote.acceptedAt,
    },
    lines: lines.map((l) => ({
      position: l.position, category: l.category, description: l.description,
      qty: l.qty, unit: l.unit, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents,
    })),
  };
}

export type PortalActionResult =
  | { ok: true; event: "comment" | "rejected" | "accepted" }
  | { ok: false; code: "not_found" | "expired" | "already_accepted" | "not_viewable" | "invalid_status"; message?: string };

export async function recordClientEvent(token: string, kind: "commented" | "rejected", payload: Record<string, unknown>): Promise<PortalActionResult> {
  const view = await getQuoteByToken(token);
  if (!view.ok) return { ok: false, code: view.code };
  await withFirm(view.firm.id, async (tx) => {
    await tx.insert(clientPortalEvents).values({ firmId: view.firm.id, quoteId: view.quote.id, eventType: kind, payload });
  });
  return { ok: true, event: kind === "rejected" ? "rejected" : "comment" };
}

export async function acceptQuoteByToken(token: string, templateVersion = "v1"): Promise<PortalActionResult & { contractId?: string; invoiceId?: string; kind?: "original" | "variation"; newContractValueCents?: number }> {
  const view = await getQuoteByToken(token);
  if (!view.ok) return { ok: false, code: view.code };
  if (view.quote.status === "accepted") return { ok: false, code: "already_accepted" };
  if (view.quote.status !== "sent") return { ok: false, code: "invalid_status" };

  // Branch on kind: variations go through acceptVariation which updates
  // the parent contract's current_value_cents + creates a variation invoice.
  const [kindProbe] = await db.select({ kind: quotes.kind }).from(quotes).where(eq(quotes.id, view.quote.id));
  if (kindProbe?.kind === "variation") {
    const { acceptVariation } = await import("./variations");
    const r = await acceptVariation(view.firm.id, view.quote.id);
    if (!r.ok) return { ok: false, code: r.code === "no_parent_contract" ? "not_viewable" : r.code === "already_accepted" ? "already_accepted" : "invalid_status" };
    return {
      ok: true, event: "accepted",
      kind: "variation", contractId: r.contractId, invoiceId: r.invoiceId,
      newContractValueCents: r.newContractValueCents,
    };
  }

  return withFirm(view.firm.id, async (tx) => {
    const [locked] = await tx.execute(dsql`SELECT id, status FROM quotes WHERE id = ${view.quote.id} FOR UPDATE`) as unknown as { id: string; status: string }[];
    if (!locked) return { ok: false as const, code: "not_found" as const };
    if (locked.status === "accepted") return { ok: false as const, code: "already_accepted" as const };
    if (locked.status !== "sent") return { ok: false as const, code: "invalid_status" as const };

    await tx.update(quotes).set({ status: "accepted", acceptedAt: new Date(), updatedAt: new Date() }).where(eq(quotes.id, view.quote.id));
    await tx.insert(clientPortalEvents).values({ firmId: view.firm.id, quoteId: view.quote.id, eventType: "accepted", payload: {} });

    const [contract] = await tx.insert(contracts).values({
      firmId: view.firm.id, quoteId: view.quote.id, status: "draft", templateVersion,
    }).returning();

    const [firmRow] = await tx.select({ prefix: firms.invoiceNumberPrefix, pct: firms.defaultDepositPctBps }).from(firms).where(eq(firms.id, view.firm.id));
    const { depositCents } = computeDeposit(view.quote.totalCents, firmRow!.pct);
    const depositGst = roundHalfUp((depositCents * view.quote.gstCents) / view.quote.totalCents);
    const depositSubtotal = depositCents - depositGst;

    const year = new Date().getUTCFullYear();
    const { invoiceNumber } = await allocateInvoiceNumber(view.firm.id, { prefix: firmRow!.prefix, year });
    const [invoice] = await tx.insert(invoices).values({
      firmId: view.firm.id, projectId: view.project.id, type: "deposit",
      amountCents: depositSubtotal, gstCents: depositGst, totalCents: depositCents,
      status: "draft", invoiceNumber,
    }).returning();

    await tx.insert(eventsTable).values({
      firmId: view.firm.id, name: "quote.accepted", subjectType: "quote", subjectId: view.quote.id,
      payload: { contractId: contract!.id, invoiceId: invoice!.id, invoiceNumber },
    });

    return { ok: true as const, event: "accepted" as const, contractId: contract!.id, invoiceId: invoice!.id };
  });
}

export async function signContractByToken(token: string, signedByName: string, signedIp: string | null): Promise<{ ok: true } | { ok: false; code: "not_found" | "expired" | "not_viewable" | "contract_not_draft" | "quote_not_accepted" }> {
  const view = await getQuoteByToken(token);
  if (!view.ok) return { ok: false, code: view.code };
  if (view.quote.status !== "accepted") return { ok: false, code: "quote_not_accepted" };

  return withFirm(view.firm.id, async (tx) => {
    const [contract] = await tx.select().from(contracts).where(and(eq(contracts.quoteId, view.quote.id), eq(contracts.status, "draft")));
    if (!contract) return { ok: false as const, code: "contract_not_draft" as const };
    const [locked] = await tx.execute(dsql`SELECT id, status FROM contracts WHERE id = ${contract.id} FOR UPDATE`) as unknown as { id: string; status: string }[];
    if (!locked || locked.status !== "draft") return { ok: false as const, code: "contract_not_draft" as const };

    await tx.update(contracts).set({ status: "signed", signedAt: new Date(), signedByName, updatedAt: new Date() }).where(eq(contracts.id, contract.id));
    if (signedIp) {
      await tx.execute(dsql`UPDATE contracts SET signed_ip = ${signedIp}::inet WHERE id = ${contract.id}`);
    }
    await tx.insert(eventsTable).values({
      firmId: view.firm.id, name: "contract.signed", subjectType: "contract", subjectId: contract.id,
      payload: { signedByName, signedIp },
    });
    return { ok: true as const };
  });
}
