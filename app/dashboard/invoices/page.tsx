import Link from "next/link";
import { redirect } from "next/navigation";
import { Receipt } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import {
  listInvoices, countInvoicesByStatus, totalOutstandingCents,
  type InvoiceSort, type InvoiceStatusFilter,
} from "@/lib/db/queries/invoices";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { InvoiceStatusPill } from "./_parts/status-pill";
import type { InvoiceType } from "@/lib/db/schema";

const STATUS_VALUES: readonly InvoiceStatusFilter[] = ["all", "draft", "sent", "overdue", "paid", "cancelled"];
const TYPE_VALUES: readonly (InvoiceType | "all")[] = ["all", "deposit", "progress", "final", "variation"];
const SORT_VALUES: readonly InvoiceSort[] = [
  "due_date:asc", "due_date:desc",
  "total:desc", "total:asc",
  "created_at:desc", "client_name:asc",
];

function coerceStatus(s: string | undefined): InvoiceStatusFilter {
  return STATUS_VALUES.includes(s as InvoiceStatusFilter) ? (s as InvoiceStatusFilter) : "all";
}
function coerceType(s: string | undefined): InvoiceType | "all" {
  return TYPE_VALUES.includes(s as InvoiceType | "all") ? (s as InvoiceType | "all") : "all";
}
function coerceSort(s: string | undefined): InvoiceSort {
  return SORT_VALUES.includes(s as InvoiceSort) ? (s as InvoiceSort) : "due_date:asc";
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; type?: string; sort?: string }>;
}) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  const sp = await searchParams;
  const status = coerceStatus(sp.status);
  const type = coerceType(sp.type);
  const sort = coerceSort(sp.sort);
  const search = sp.q?.trim() || undefined;

  const [rows, counts, outstanding] = await Promise.all([
    listInvoices(s.firmId, { search, status, type, sort }),
    countInvoicesByStatus(s.firmId),
    totalOutstandingCents(s.firmId),
  ]);

  const hasFilters = !!search || status !== "all" || type !== "all";
  const total = counts.draft + counts.sent + counts.paid;

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle={
          <>
            Every client invoice — issued, sent, and paid across all projects.
            {outstanding > 0 && (
              <span className="ml-2 font-mono tabular-nums text-foreground">
                · {centsToSgd(outstanding)} outstanding
              </span>
            )}
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search invoice number, project, client…" className="w-80" />
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground mr-1">Status:</span>
        <FilterPill label={`All (${total})`}        sp={sp} param="status" v="all"      active={status === "all"} />
        <FilterPill label={`Draft (${counts.draft})`}   sp={sp} param="status" v="draft"    active={status === "draft"} />
        <FilterPill label={`Sent (${counts.sent})`}     sp={sp} param="status" v="sent"     active={status === "sent"} />
        <FilterPill label={`Overdue (${counts.overdue})`} sp={sp} param="status" v="overdue" active={status === "overdue"} tone={counts.overdue > 0 ? "danger" : undefined} />
        <FilterPill label={`Paid (${counts.paid})`}     sp={sp} param="status" v="paid"     active={status === "paid"} />
        <FilterPill label={`Cancelled (${counts.cancelled})`} sp={sp} param="status" v="cancelled" active={status === "cancelled"} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground mr-1">Type:</span>
        {TYPE_VALUES.map((t) => (
          <FilterPill key={t} label={t === "all" ? "All types" : t} sp={sp} param="type" v={t} active={type === t} />
        ))}
        <span className="ml-auto text-muted-foreground">Sort:</span>
        <SortLink label="Due ↑"        sp={sp} value="due_date:asc"   active={sort === "due_date:asc"} />
        <SortLink label="Due ↓"        sp={sp} value="due_date:desc"  active={sort === "due_date:desc"} />
        <SortLink label="Value ↓"      sp={sp} value="total:desc"     active={sort === "total:desc"} />
        <SortLink label="Newest"       sp={sp} value="created_at:desc" active={sort === "created_at:desc"} />
        <SortLink label="Client A→Z"   sp={sp} value="client_name:asc" active={sort === "client_name:asc"} />
      </div>

      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={Receipt}
            title={hasFilters ? "No invoices match these filters" : "No invoices yet"}
            description={hasFilters
              ? "Try a different search or clear the filters."
              : "Invoices are created when contracts are signed or progress claims raised — not directly from this page."}
          />
        </ContentCard>
      ) : (
        <ContentCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total (SGD)</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead>Due</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className="group">
                  <TableCell className="font-mono text-xs">
                    <Link
                      href={`/dashboard/invoices/${r.id}` as never}
                      className="text-primary underline-offset-2 hover:underline"
                    >
                      {r.invoiceNumber ?? r.id.slice(0, 8)}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm">
                    <Link href={`/dashboard/projects/${r.projectId}` as never} className="hover:underline">
                      {r.projectName ?? "—"}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm">
                    {r.clientId
                      ? <Link href={`/dashboard/clients/${r.clientId}` as never} className="hover:underline">{r.clientName ?? "—"}</Link>
                      : "—"}
                  </TableCell>
                  <TableCell className="text-xs capitalize text-muted-foreground">{r.type}</TableCell>
                  <TableCell><InvoiceStatusPill status={r.status} isOverdue={r.isOverdue} /></TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{centsToSgd(r.totalCents)}</TableCell>
                  <TableCell className={`text-right font-mono tabular-nums ${r.balanceCents > 0 ? "" : "text-muted-foreground"}`}>
                    {centsToSgd(r.balanceCents)}
                  </TableCell>
                  <TableCell className={`font-mono text-xs ${r.isOverdue ? "text-destructive" : ""}`}>
                    {r.dueDate ? new Date(r.dueDate).toLocaleDateString() : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ContentCard>
      )}
    </div>
  );
}

function buildHref(
  sp: { q?: string; status?: string; type?: string; sort?: string },
  overrides: Record<string, string | undefined>,
) {
  const merged: Record<string, string | undefined> = { q: sp.q, status: sp.status, type: sp.type, sort: sp.sort, ...overrides };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v && v !== "all") params.set(k, v);
  const qs = params.toString();
  return (qs ? `/dashboard/invoices?${qs}` : "/dashboard/invoices") as `/dashboard/invoices?${string}`;
}

function FilterPill({
  label, sp, param, v, active, tone,
}: {
  label: string;
  sp: { q?: string; status?: string; type?: string; sort?: string };
  param: "status" | "type";
  v: string;
  active: boolean;
  tone?: "danger";
}) {
  const activeClass = tone === "danger"
    ? "border-destructive bg-destructive/10 text-destructive"
    : "border-primary bg-primary/10 text-primary";
  return (
    <Link
      href={buildHref(sp, { [param]: v })}
      className={`rounded-full border px-3 py-1 capitalize transition-colors ${
        active ? activeClass : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}

function SortLink({
  label, sp, value, active,
}: {
  label: string;
  sp: { q?: string; status?: string; type?: string; sort?: string };
  value: InvoiceSort;
  active: boolean;
}) {
  return (
    <Link
      href={buildHref(sp, { sort: value })}
      className={`rounded-md px-2 py-0.5 transition-colors ${
        active ? "bg-muted text-foreground font-medium" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}
