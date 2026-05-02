import Link from "next/link";
import { redirect } from "next/navigation";
import { FileSignature } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { listContracts, countContractsByStatus, type ContractSort } from "@/lib/db/queries/contracts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { ContractStatusPill } from "./_parts/status-pill";
import type { ContractStatus } from "@/lib/db/schema";

const STATUS_VALUES: readonly (ContractStatus | "all")[] = ["all", "draft", "sent", "signed"];
const SORT_VALUES: readonly ContractSort[] = [
  "created_at:desc", "created_at:asc",
  "signed_at:desc", "signed_at:asc",
  "value:desc", "value:asc",
];

function coerceStatus(s: string | undefined): ContractStatus | "all" {
  return STATUS_VALUES.includes(s as ContractStatus | "all") ? (s as ContractStatus | "all") : "all";
}
function coerceSort(s: string | undefined): ContractSort {
  return SORT_VALUES.includes(s as ContractSort) ? (s as ContractSort) : "created_at:desc";
}

export default async function ContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; sort?: string }>;
}) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  const sp = await searchParams;
  const status = coerceStatus(sp.status);
  const sort = coerceSort(sp.sort);
  const search = sp.q?.trim() || undefined;

  const [rows, counts] = await Promise.all([
    listContracts(s.firmId, { search, status, sort }),
    countContractsByStatus(s.firmId),
  ]);

  const hasFilters = !!search || status !== "all";
  const total = (counts.draft ?? 0) + (counts.sent ?? 0) + (counts.signed ?? 0);

  return (
    <div>
      <PageHeader
        title="Contracts"
        subtitle="Every signed contract — original engagements and variations across all projects."
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search project, client, signed-by…" className="w-80" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <FilterPill label={`All (${total})`} sp={sp} status="all" active={status === "all"} />
        <FilterPill label={`Draft (${counts.draft ?? 0})`} sp={sp} status="draft" active={status === "draft"} />
        <FilterPill label={`Sent (${counts.sent ?? 0})`} sp={sp} status="sent" active={status === "sent"} />
        <FilterPill label={`Signed (${counts.signed ?? 0})`} sp={sp} status="signed" active={status === "signed"} />
        <span className="ml-auto text-muted-foreground">Sort:</span>
        <SortLink label="Newest" sp={sp} value="created_at:desc" active={sort === "created_at:desc"} />
        <SortLink label="Oldest" sp={sp} value="created_at:asc" active={sort === "created_at:asc"} />
        <SortLink label="Value ↓" sp={sp} value="value:desc" active={sort === "value:desc"} />
        <SortLink label="Recently signed" sp={sp} value="signed_at:desc" active={sort === "signed_at:desc"} />
      </div>

      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={FileSignature}
            title={hasFilters ? "No contracts match these filters" : "No contracts yet"}
            description={hasFilters
              ? "Try a different search or clear the filters."
              : "Contracts are created when a client accepts a quote — you cannot create one directly. Send a quote, get acceptance, and the contract will appear here."}
          />
        </ContentCard>
      ) : (
        <ContentCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Value (SGD)</TableHead>
                <TableHead>Signed</TableHead>
                <TableHead>Signed by</TableHead>
                <TableHead className="text-xs text-muted-foreground">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className="group">
                  <TableCell>
                    <Link
                      href={`/dashboard/contracts/${r.id}` as never}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {r.projectName ?? "—"}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm">
                    {r.clientId
                      ? <Link href={`/dashboard/clients/${r.clientId}` as never} className="hover:underline">{r.clientName ?? "—"}</Link>
                      : "—"}
                  </TableCell>
                  <TableCell><ContractStatusPill status={r.status} /></TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {centsToSgd(r.currentValueCents)}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {r.signedAt ? new Date(r.signedAt).toLocaleDateString() : "—"}
                  </TableCell>
                  <TableCell className="text-sm">{r.signedByName ?? "—"}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {new Date(r.createdAt).toLocaleDateString()}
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

function buildHref(sp: { q?: string; status?: string; sort?: string }, overrides: Record<string, string | undefined>) {
  const merged: Record<string, string | undefined> = { q: sp.q, status: sp.status, sort: sp.sort, ...overrides };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
  const qs = params.toString();
  return (qs ? `/dashboard/contracts?${qs}` : "/dashboard/contracts") as `/dashboard/contracts?${string}`;
}

function FilterPill({
  label, sp, status, active,
}: {
  label: string;
  sp: { q?: string; status?: string; sort?: string };
  status: ContractStatus | "all";
  active: boolean;
}) {
  return (
    <Link
      href={buildHref(sp, { status: status === "all" ? undefined : status })}
      className={`rounded-full border px-3 py-1 transition-colors ${
        active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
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
  sp: { q?: string; status?: string; sort?: string };
  value: ContractSort;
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
