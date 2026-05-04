import { and, asc, desc, eq, ilike, isNull, lt, ne, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { invoices, projects, clients, events } from "@/lib/db/schema";
import type { InvoiceStatus, InvoiceType } from "@/lib/db/schema";

/**
 * "Overdue" is a derived bucket — there is no DB column for it. An
 * invoice is overdue when status='sent' AND due_date < today AND
 * paid_amount_cents < total_cents. The list query exposes a virtual
 * filter token `'overdue'` alongside the real DB statuses.
 */
export type InvoiceStatusFilter = InvoiceStatus | "overdue" | "all";

export type InvoiceListRow = {
  id: string;
  invoiceNumber: string | null;
  type: InvoiceType;
  status: InvoiceStatus;
  isOverdue: boolean;
  totalCents: number;
  amountCents: number;
  gstCents: number;
  /** Cumulative amount paid (gap-hunt schema-fixes — supports partials). */
  paidAmountCents: number;
  /** Outstanding balance = total_cents - paid_amount_cents. */
  balanceCents: number;
  dueDate: string | null;
  paidAt: string | null;
  createdAt: string;
  projectId: string;
  projectName: string | null;
  clientId: string | null;
  clientName: string | null;
};

export type InvoiceSort =
  | "due_date:asc" | "due_date:desc"
  | "total:desc" | "total:asc"
  | "created_at:desc" | "created_at:asc"
  | "client_name:asc";

export type InvoiceListOpts = {
  search?: string;
  status?: InvoiceStatusFilter;
  type?: InvoiceType | "all";
  sort?: InvoiceSort;
};

function todayIso(): string {
  return new Date().toISOString();
}

export async function listInvoices(
  firmId: string,
  opts: InvoiceListOpts = {},
): Promise<InvoiceListRow[]> {
  return withFirm(firmId, async (tx) => {
    const status = opts.status ?? "all";
    const cutoff = todayIso();

    const statusFilter = (() => {
      if (status === "all") {
        // gap-hunt schema-fixes: 'all' excludes cancelled — cancelled
        // invoices live behind their own filter chip.
        return ne(invoices.status, "cancelled");
      }
      if (status === "overdue") {
        // Pass ISO string + cast to timestamptz to dodge the postgres.js
        // Date-binding bug documented project-wide.
        return and(
          eq(invoices.status, "sent"),
          dsql`${invoices.paidAmountCents} < ${invoices.totalCents}`,
          dsql`${invoices.dueDate} < ${cutoff}::timestamptz`,
        );
      }
      return eq(invoices.status, status);
    })();

    const filters = [
      statusFilter,
      opts.type && opts.type !== "all" ? eq(invoices.type, opts.type) : undefined,
      opts.search
        ? or(
            ilike(invoices.invoiceNumber, `%${opts.search}%`),
            ilike(projects.name, `%${opts.search}%`),
            ilike(clients.name, `%${opts.search}%`),
          )
        : undefined,
    ].filter(Boolean);

    const orderBy = (() => {
      switch (opts.sort) {
        case "due_date:desc":  return [desc(invoices.dueDate), desc(invoices.createdAt)];
        case "total:desc":     return [desc(invoices.totalCents)];
        case "total:asc":      return [asc(invoices.totalCents)];
        case "created_at:desc":return [desc(invoices.createdAt)];
        case "created_at:asc": return [asc(invoices.createdAt)];
        case "client_name:asc":return [asc(clients.name), desc(invoices.createdAt)];
        case "due_date:asc":
        default:               return [asc(invoices.dueDate), asc(invoices.createdAt)];
      }
    })();

    const rows = await tx.select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      type: invoices.type,
      status: invoices.status,
      totalCents: invoices.totalCents,
      amountCents: invoices.amountCents,
      gstCents: invoices.gstCents,
      paidAmountCents: invoices.paidAmountCents,
      dueDate: invoices.dueDate,
      paidAt: invoices.paidAt,
      createdAt: invoices.createdAt,
      projectId: invoices.projectId,
      projectName: projects.name,
      clientId: clients.id,
      clientName: clients.name,
    })
      .from(invoices)
      .leftJoin(projects, eq(projects.id, invoices.projectId))
      .leftJoin(clients, eq(clients.id, projects.clientId))
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(...orderBy);

    const now = new Date();
    return rows.map((r) => {
      // Cancelled is never overdue (treated like fully paid for AR purposes).
      const balanceCents = r.status === "cancelled" ? 0 : r.totalCents - r.paidAmountCents;
      const isOverdue =
        r.status === "sent" && balanceCents > 0 && r.dueDate !== null && r.dueDate < now;
      return {
        ...r,
        isOverdue,
        balanceCents,
        dueDate: r.dueDate ? r.dueDate.toISOString() : null,
        paidAt: r.paidAt ? r.paidAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      };
    });
  });
}

/**
 * Counts invoices per status bucket — mirrors filter chips on the list
 * page. Includes an "overdue" derived bucket alongside the DB statuses.
 */
export async function countInvoicesByStatus(
  firmId: string,
): Promise<Record<"draft" | "sent" | "paid" | "overdue" | "cancelled", number>> {
  return withFirm(firmId, async (tx) => {
    const cutoff = todayIso();
    const buckets = await tx.select({
      status: invoices.status,
      n: dsql<number>`count(*)::int`,
    }).from(invoices).groupBy(invoices.status);
    const out = { draft: 0, sent: 0, paid: 0, overdue: 0, cancelled: 0 };
    for (const r of buckets) out[r.status as "draft" | "sent" | "paid" | "cancelled"] = r.n;
    const [overdue] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(invoices)
      .where(and(
        eq(invoices.status, "sent"),
        dsql`${invoices.paidAmountCents} < ${invoices.totalCents}`,
        dsql`${invoices.dueDate} < ${cutoff}::timestamptz`,
      ));
    out.overdue = overdue?.n ?? 0;
    return out;
  });
}

/** Outstanding total — used in stat-card / today-view callouts. */
export async function totalOutstandingCents(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({
      total: dsql<number>`coalesce(sum(${invoices.totalCents} - ${invoices.paidAmountCents}), 0)::bigint`,
    }).from(invoices).where(and(
      eq(invoices.status, "sent"),
      dsql`${invoices.paidAmountCents} < ${invoices.totalCents}`,
    ));
    return Number(r?.total ?? 0);
  });
}

// ─── Detail + mutations (gap-hunt schema-fixes slice) ─────────────────

export async function getInvoiceWithRelations(firmId: string, invoiceId: string) {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select({
      i: invoices, projectName: projects.name,
      clientId: clients.id, clientName: clients.name,
    })
      .from(invoices)
      .leftJoin(projects, eq(projects.id, invoices.projectId))
      .leftJoin(clients, eq(clients.id, projects.clientId))
      .where(eq(invoices.id, invoiceId));
    if (!row) return null;
    const balanceCents = row.i.status === "cancelled" ? 0 : row.i.totalCents - row.i.paidAmountCents;
    return {
      invoice: row.i,
      projectName: row.projectName,
      clientId: row.clientId,
      clientName: row.clientName,
      balanceCents,
    };
  });
}

/**
 * Cancel an invoice. Valid from draft / sent (not paid). Captures the
 * reason in the events log; preserves all data on the row so cancellation
 * is auditable. Status moves to 'cancelled'; AR aging treats cancelled
 * like fully-paid.
 */
export async function cancelInvoice(
  firmId: string, invoiceId: string, actorUserId: string, reason: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!reason || reason.trim().length < 3) {
    return { ok: false as const, error: "reason_required" };
  }
  return withFirm(firmId, async (tx) => {
    const [current] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId));
    if (!current) return { ok: false as const, error: "not_found" };
    if (current.status === "paid" || current.paidAt !== null) {
      return { ok: false as const, error: "cannot_cancel_paid" };
    }
    if (current.status === "cancelled") {
      return { ok: false as const, error: "already_cancelled" };
    }
    await tx.update(invoices).set({
      status: "cancelled", updatedAt: new Date(),
    }).where(eq(invoices.id, invoiceId));
    await tx.insert(events).values({
      firmId, name: "invoice.cancelled",
      subjectType: "invoice", subjectId: invoiceId, actorUserId,
      payload: { priorStatus: current.status, reason: reason.trim().slice(0, 1000) },
    });
    return { ok: true as const };
  });
}

/**
 * Record a partial payment. Increments paid_amount_cents by the amount.
 * If the cumulative amount reaches total_cents, paid_at is set and
 * status moves to 'paid' (mirroring the existing fully-paid sentinel).
 */
export async function recordPartialPayment(
  firmId: string, invoiceId: string, actorUserId: string,
  amountCents: number,
  opts: { paymentMethod?: string | null; paymentReference?: string | null } = {},
): Promise<{ ok: true; newBalanceCents: number } | { ok: false; error: string }> {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { ok: false as const, error: "amount_must_be_positive_integer" };
  }
  return withFirm(firmId, async (tx) => {
    const [current] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId));
    if (!current) return { ok: false as const, error: "not_found" };
    if (current.status === "cancelled") return { ok: false as const, error: "invoice_cancelled" };
    if (current.status === "draft") return { ok: false as const, error: "invoice_not_sent" };
    const remaining = current.totalCents - current.paidAmountCents;
    if (amountCents > remaining) {
      return { ok: false as const, error: `amount_exceeds_remaining:${remaining}` };
    }
    const newPaid = current.paidAmountCents + amountCents;
    const isFull = newPaid >= current.totalCents;
    await tx.update(invoices).set({
      paidAmountCents: newPaid,
      status: isFull ? "paid" : current.status,
      paidAt: isFull ? new Date() : current.paidAt,
      paymentMethod: opts.paymentMethod ?? current.paymentMethod,
      paymentReference: opts.paymentReference ?? current.paymentReference,
      updatedAt: new Date(),
    }).where(eq(invoices.id, invoiceId));
    await tx.insert(events).values({
      firmId, name: isFull ? "invoice.paid" : "invoice.payment_recorded",
      subjectType: "invoice", subjectId: invoiceId, actorUserId,
      payload: {
        amountCents, newPaidAmountCents: newPaid,
        totalCents: current.totalCents,
        paymentMethod: opts.paymentMethod ?? null,
        paymentReference: opts.paymentReference ?? null,
        becameFullyPaid: isFull,
      },
    });
    return { ok: true as const, newBalanceCents: current.totalCents - newPaid };
  });
}

/**
 * Mark an invoice fully paid in one step (existing UX preserved).
 * Equivalent to recordPartialPayment(remainingBalance).
 */
export async function markInvoicePaid(
  firmId: string, invoiceId: string, actorUserId: string,
  opts: { paymentMethod?: string | null; paymentReference?: string | null } = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [current] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId));
    if (!current) return { ok: false as const, error: "not_found" };
    if (current.status === "cancelled") return { ok: false as const, error: "invoice_cancelled" };
    if (current.status === "paid") return { ok: false as const, error: "already_paid" };
    if (current.status === "draft") return { ok: false as const, error: "invoice_not_sent" };
    const remaining = current.totalCents - current.paidAmountCents;
    if (remaining <= 0) return { ok: false as const, error: "already_paid" };
    await tx.update(invoices).set({
      paidAmountCents: current.totalCents,
      status: "paid",
      paidAt: new Date(),
      paymentMethod: opts.paymentMethod ?? current.paymentMethod,
      paymentReference: opts.paymentReference ?? current.paymentReference,
      updatedAt: new Date(),
    }).where(eq(invoices.id, invoiceId));
    await tx.insert(events).values({
      firmId, name: "invoice.paid",
      subjectType: "invoice", subjectId: invoiceId, actorUserId,
      payload: {
        amountCents: remaining, newPaidAmountCents: current.totalCents,
        totalCents: current.totalCents,
        paymentMethod: opts.paymentMethod ?? null,
        paymentReference: opts.paymentReference ?? null,
        becameFullyPaid: true, source: "mark_paid_full",
      },
    });
    return { ok: true as const };
  });
}

// `lt` is imported for future use (date-bounded filters); silence unused warn.
void lt; void or; void isNull;
