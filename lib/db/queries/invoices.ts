import { and, asc, desc, eq, ilike, isNull, lt, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { invoices, projects, clients } from "@/lib/db/schema";
import type { InvoiceStatus, InvoiceType } from "@/lib/db/schema";

/**
 * "Overdue" is a derived bucket — there is no DB column for it. An
 * invoice is overdue when status='sent' AND due_date < today AND
 * paid_at IS NULL. The list query exposes a virtual filter token
 * `'overdue'` alongside the real DB statuses.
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
  /** Outstanding balance — totalCents when not paid, 0 when paid. */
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
      if (status === "all") return undefined;
      if (status === "overdue") {
        // Pass ISO string + cast to timestamptz to dodge the postgres.js
        // Date-binding bug documented project-wide.
        return and(
          eq(invoices.status, "sent"),
          isNull(invoices.paidAt),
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
      const isOverdue =
        r.status === "sent" && r.paidAt === null && r.dueDate !== null && r.dueDate < now;
      const balanceCents = r.paidAt === null ? r.totalCents : 0;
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
): Promise<Record<"draft" | "sent" | "paid" | "overdue", number>> {
  return withFirm(firmId, async (tx) => {
    const cutoff = todayIso();
    const buckets = await tx.select({
      status: invoices.status,
      n: dsql<number>`count(*)::int`,
    }).from(invoices).groupBy(invoices.status);
    const out = { draft: 0, sent: 0, paid: 0, overdue: 0 };
    for (const r of buckets) out[r.status as "draft" | "sent" | "paid"] = r.n;
    const [overdue] = await tx.select({ n: dsql<number>`count(*)::int` })
      .from(invoices)
      .where(and(
        eq(invoices.status, "sent"),
        isNull(invoices.paidAt),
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
      total: dsql<number>`coalesce(sum(${invoices.totalCents}), 0)::bigint`,
    }).from(invoices).where(and(
      eq(invoices.status, "sent"),
      isNull(invoices.paidAt),
    ));
    return Number(r?.total ?? 0);
  });
}

// `lt` is imported for future use (date-bounded filters); silence unused warn.
void lt;
