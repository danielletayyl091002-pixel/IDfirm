import { and, asc, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  clients, projects, quotes, contracts, invoices, commsMessages, events, clientMetrics,
} from "@/lib/db/schema";

export type ClientListRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  lifetimeValueCents: number;
  activeProjectCount: number;
  totalProjectCount: number;
  daysSinceLastInteraction: number | null;
  upsellCandidate: boolean;
  metricsComputedAt: string | null;
  createdAt: string;
  tier: string;
};

export async function listClients(
  firmId: string,
  opts: { search?: string; hasActive?: boolean; upsell?: boolean } = {},
): Promise<ClientListRow[]> {
  return withFirm(firmId, async (tx) => {
    const filters = [
      opts.search
        ? or(
            ilike(clients.name, `%${opts.search}%`),
            ilike(clients.email, `%${opts.search}%`),
            ilike(clients.phone, `%${opts.search}%`),
          )
        : undefined,
    ].filter(Boolean);

    const rows = await tx.select({
      id: clients.id, name: clients.name, email: clients.email, phone: clients.phone,
      address: clients.address, createdAt: clients.createdAt,
      tier: clients.tier,
      ltv: clientMetrics.lifetimeValueCents,
      active: clientMetrics.activeProjectCount,
      total: clientMetrics.totalProjectCount,
      daysSince: clientMetrics.daysSinceLastInteraction,
      upsell: clientMetrics.upsellCandidate,
      computedAt: clientMetrics.computedAt,
    }).from(clients)
      .leftJoin(clientMetrics, eq(clientMetrics.clientId, clients.id))
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(asc(clients.name));

    const filtered = rows.filter((r) => {
      if (opts.hasActive && (r.active ?? 0) === 0) return false;
      if (opts.upsell && !r.upsell) return false;
      return true;
    });

    return filtered.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone,
      address: r.address,
      lifetimeValueCents: Number(r.ltv ?? 0),
      activeProjectCount: r.active ?? 0,
      totalProjectCount: r.total ?? 0,
      daysSinceLastInteraction: r.daysSince ?? null,
      upsellCandidate: Boolean(r.upsell),
      metricsComputedAt: r.computedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      tier: r.tier,
    }));
  });
}

export async function getClientWithRelations(firmId: string, clientId: string) {
  return withFirm(firmId, async (tx) => {
    const [client] = await tx.select().from(clients).where(eq(clients.id, clientId));
    if (!client) return null;

    const [metrics] = await tx.select().from(clientMetrics).where(and(
      eq(clientMetrics.firmId, firmId), eq(clientMetrics.clientId, clientId),
    ));

    const relProjects = await tx.select({
      id: projects.id, name: projects.name, status: projects.status,
      currentPhase: projects.currentPhase,
      targetCompletionDate: projects.targetCompletionDate,
      budgetTotalCents: projects.budgetTotalCents,
      createdAt: projects.createdAt,
    }).from(projects).where(eq(projects.clientId, clientId))
      .orderBy(desc(projects.createdAt));

    const projectIds = relProjects.map((p) => p.id);

    const relQuotes = projectIds.length > 0
      ? await tx.select({
          id: quotes.id, projectId: quotes.projectId, version: quotes.version,
          status: quotes.status, totalCents: quotes.totalCents, createdAt: quotes.createdAt,
        }).from(quotes).where(inArray(quotes.projectId, projectIds))
          .orderBy(desc(quotes.createdAt))
      : [];

    const relContracts = projectIds.length > 0
      ? await tx.select({
          id: contracts.id, status: contracts.status, signedAt: contracts.signedAt,
          quoteId: contracts.quoteId, createdAt: contracts.createdAt,
        }).from(contracts)
          .innerJoin(quotes, eq(quotes.id, contracts.quoteId))
          .where(inArray(quotes.projectId, projectIds))
      : [];

    const relInvoices = projectIds.length > 0
      ? await tx.select({
          id: invoices.id, invoiceNumber: invoices.invoiceNumber, type: invoices.type,
          status: invoices.status, totalCents: invoices.totalCents, projectId: invoices.projectId,
          dueDate: invoices.dueDate, paidAt: invoices.paidAt, createdAt: invoices.createdAt,
        }).from(invoices).where(inArray(invoices.projectId, projectIds))
          .orderBy(desc(invoices.createdAt))
      : [];

    const relComms = await tx.select({
      id: commsMessages.id, direction: commsMessages.direction, channel: commsMessages.channel,
      subject: commsMessages.subject, body: commsMessages.body, status: commsMessages.status,
      createdAt: commsMessages.createdAt,
    }).from(commsMessages).where(eq(commsMessages.clientId, clientId))
      .orderBy(desc(commsMessages.createdAt)).limit(100);

    const relEvents = projectIds.length > 0
      ? await tx.select({
          id: events.id, name: events.name, subjectType: events.subjectType,
          subjectId: events.subjectId, occurredAt: events.occurredAt,
        }).from(events).where(inArray(events.subjectId, projectIds))
          .orderBy(desc(events.occurredAt)).limit(50)
      : [];

    return { client, metrics, projects: relProjects, quotes: relQuotes, contracts: relContracts, invoices: relInvoices, comms: relComms, events: relEvents };
  });
}

export type CreateClientInput = {
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  tier?: "vip" | "standard" | "one_off" | "prospect";
  tierOverride?: boolean;
  referralSource?: string | null;
  notesRelationship?: string | null;
  pdpaConsent: boolean;
};

/**
 * Direct client creation — bypasses the lead → conversion path. Use for
 * existing relationships, inbound referrals, and pilot-firm imports.
 * Atomic: clients row + client.created event. Caller wires referral
 * linkage separately via recordReferral after this resolves.
 */
export async function createClient(
  firmId: string,
  actorUserId: string,
  input: CreateClientInput,
): Promise<{ ok: true; clientId: string } | { ok: false; error: string }> {
  if (!input.pdpaConsent) return { ok: false as const, error: "pdpa_consent_required" };
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(clients).values({
      firmId,
      name: input.name.trim(),
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      pdpaConsentAt: new Date(),
      tier: input.tier ?? "prospect",
      tierOverride: input.tierOverride ?? false,
      referralSource: input.referralSource?.trim() || null,
      notesRelationship: input.notesRelationship?.trim() || null,
    }).returning({ id: clients.id });
    if (!row) return { ok: false as const, error: "insert_failed" };
    await tx.insert(events).values({
      firmId,
      name: "client.created",
      subjectType: "client",
      subjectId: row.id,
      actorUserId,
      payload: {
        source: "direct_create",
        tier: input.tier ?? "prospect",
        tierOverride: input.tierOverride ?? false,
        hasReferralSource: !!input.referralSource,
      },
    });
    return { ok: true as const, clientId: row.id };
  });
}
