import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { commsMessages, clientPortalEvents, quotes, clients } from "@/lib/db/schema";

export type OutboundInput = {
  clientId: string;
  projectId?: string | null;
  channel: "email" | "whatsapp" | "sms" | "phone_note";
  subject?: string | null;
  body: string;
  authorUserId?: string | null;
  related?: { kind: "quote" | "contract" | "invoice"; id: string } | null;
};

export async function sendOutboundMessage(firmId: string, input: OutboundInput): Promise<{ id: string; status: "queued" | "sent" }> {
  // phone_note = manual log (treated as already-"sent"); channels with real
  // delivery (email/whatsapp/sms) land as 'queued' until Phase 3 integrations.
  const status: "queued" | "sent" = input.channel === "phone_note" ? "sent" : "queued";
  return withFirm(firmId, async (tx) => {
    const related = input.related;
    const [row] = await tx.insert(commsMessages).values({
      firmId,
      clientId: input.clientId,
      projectId: input.projectId ?? null,
      direction: "outbound",
      channel: input.channel,
      subject: input.subject ?? null,
      body: input.body,
      authorUserId: input.authorUserId ?? null,
      relatedQuoteId: related?.kind === "quote" ? related.id : null,
      relatedContractId: related?.kind === "contract" ? related.id : null,
      relatedInvoiceId: related?.kind === "invoice" ? related.id : null,
      status,
      sentAt: status === "sent" ? new Date() : null,
    }).returning();
    return { id: row!.id, status };
  });
}

export type CommsFilters = {
  direction?: "inbound" | "outbound";
  channel?: string;
  clientId?: string;
  search?: string;
  status?: string;
};

export async function listComms(firmId: string, filters: CommsFilters = {}) {
  return withFirm(firmId, (tx) => {
    const where = [
      filters.direction ? eq(commsMessages.direction, filters.direction) : undefined,
      filters.channel ? eq(commsMessages.channel, filters.channel) : undefined,
      filters.clientId ? eq(commsMessages.clientId, filters.clientId) : undefined,
      filters.status ? eq(commsMessages.status, filters.status) : undefined,
      filters.search ? or(ilike(commsMessages.subject, `%${filters.search}%`), ilike(commsMessages.body, `%${filters.search}%`)) : undefined,
    ].filter(Boolean);
    return tx.select({
      id: commsMessages.id, direction: commsMessages.direction, channel: commsMessages.channel,
      subject: commsMessages.subject, body: commsMessages.body, status: commsMessages.status,
      createdAt: commsMessages.createdAt, sentAt: commsMessages.sentAt,
      clientId: commsMessages.clientId, clientName: clients.name,
      relatedQuoteId: commsMessages.relatedQuoteId,
      relatedContractId: commsMessages.relatedContractId,
      relatedInvoiceId: commsMessages.relatedInvoiceId,
    }).from(commsMessages)
      .leftJoin(clients, eq(clients.id, commsMessages.clientId))
      .where(where.length ? and(...(where as [])) : undefined)
      .orderBy(desc(commsMessages.createdAt))
      .limit(500);
  });
}

export async function getComm(firmId: string, id: string) {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select().from(commsMessages).where(eq(commsMessages.id, id));
    return r ?? null;
  });
}

export async function updateCommStatus(firmId: string, id: string, status: "queued" | "sent" | "failed" | "delivered" | "read") {
  return withFirm(firmId, async (tx) => {
    await tx.update(commsMessages).set({
      status, sentAt: status === "sent" || status === "delivered" ? new Date() : undefined,
      updatedAt: new Date(),
    }).where(eq(commsMessages.id, id));
  });
}

/**
 * Bulk mark-read: sets status='read' on up to 100 inbound messages at once.
 * Only applies to inbound rows (outbound status is workflow state and must
 * be transitioned explicitly).
 */
export async function bulkMarkCommsRead(firmId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const rows = await tx.update(commsMessages)
      .set({ status: "read", updatedAt: new Date() })
      .where(and(inArray(commsMessages.id, ids), eq(commsMessages.direction, "inbound")))
      .returning({ id: commsMessages.id });
    return rows.length;
  });
}

/**
 * Bulk status transition for OUTBOUND messages only. Useful for marking a
 * batch of queued outbound as sent/failed without hitting delivery-side
 * infrastructure yet.
 */
export async function bulkUpdateOutboundCommsStatus(
  firmId: string,
  ids: string[],
  status: "queued" | "sent" | "failed" | "delivered",
): Promise<number> {
  if (ids.length === 0) return 0;
  return withFirm(firmId, async (tx) => {
    const rows = await tx.update(commsMessages)
      .set({
        status,
        sentAt: status === "sent" || status === "delivered" ? new Date() : undefined,
        updatedAt: new Date(),
      })
      .where(and(inArray(commsMessages.id, ids), eq(commsMessages.direction, "outbound")))
      .returning({ id: commsMessages.id });
    return rows.length;
  });
}

/**
 * Backfill inbound portal events as comms_messages. Idempotent via the
 * UNIQUE(firm_id, external_message_id) partial index.
 */
export async function backfillCommsFromPortalEvents(firmId: string): Promise<{ inserted: number }> {
  return withFirm(firmId, async (tx) => {
    const portalEvents = await tx.select().from(clientPortalEvents);
    let inserted = 0;
    for (const e of portalEvents) {
      if (e.eventType !== "commented" && e.eventType !== "rejected") continue;
      // Resolve the clientId via quote → project
      const [q] = await tx.select({ projectId: quotes.projectId }).from(quotes).where(eq(quotes.id, e.quoteId));
      if (!q) continue;
      const [p] = await tx.execute((await import("drizzle-orm")).sql`SELECT client_id FROM projects WHERE id = ${q.projectId}`) as unknown as { client_id: string }[];
      if (!p?.client_id) continue;
      const body = String((e.payload as Record<string, unknown>)?.body ?? "(no body)");
      const result = await tx.insert(commsMessages).values({
        firmId, clientId: p.client_id, direction: "inbound",
        channel: "portal",
        subject: e.eventType === "rejected" ? "Change request" : "Client comment",
        body, status: "delivered",
        relatedQuoteId: e.quoteId,
        externalMessageId: `portal_event:${e.id}`,
        sentAt: e.createdAt,
      }).onConflictDoNothing().returning({ id: commsMessages.id });
      if (result.length > 0) inserted++;
    }
    return { inserted };
  });
}
