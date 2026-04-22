import { redirect } from "next/navigation";
import Link from "next/link";
import { Users } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { listLeads, type LeadSort } from "@/lib/db/queries/leads";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { SortableHeader } from "@/components/ui/sortable-header";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { LeadsFilters } from "./leads-filters";

const ALLOWED_SORTS: readonly LeadSort[] = ["created_at:desc", "created_at:asc", "status:asc", "status:desc"];
function coerceSort(raw: string | undefined): LeadSort {
  return (raw && (ALLOWED_SORTS as readonly string[]).includes(raw)) ? (raw as LeadSort) : "created_at:desc";
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; propertyType?: string; sort?: string; cursor?: string }>;
}) {
  const session = await getDevSession();
  if (!session) redirect("/login");
  const sp = await searchParams;

  const { rows, nextCursor } = await listLeads({
    firmId: session.firmId,
    search: sp.q?.trim() || undefined,
    status: sp.status && sp.status !== "all" ? sp.status : undefined,
    propertyType: sp.propertyType && sp.propertyType !== "all" ? sp.propertyType : undefined,
    sort: coerceSort(sp.sort),
    cursor: sp.cursor ?? null,
  });
  const hasPrev = Boolean(sp.cursor);
  const hasFilters = Boolean(sp.q?.trim() || (sp.status && sp.status !== "all") || (sp.propertyType && sp.propertyType !== "all"));

  return (
    <>
      <PageHeader
        title="Leads"
        subtitle={<>{session.firmName} — web intake at <code className="rounded bg-muted px-1 py-0.5 text-xs">/intake/{session.firmName.toLowerCase().replace(/\s+/g, "-")}</code></>}
      />

      <LeadsFilters currentQ={sp.q ?? ""} currentStatus={sp.status ?? "all"} currentPropertyType={sp.propertyType ?? "all"} />

      {rows.length === 0 ? (
        <div className="mt-4">
          <ContentCard>
            <EmptyState
              icon={Users}
              title={hasFilters ? "No leads match these filters" : "No leads yet"}
              description={hasFilters
                ? "Try clearing the search or changing the status / property filter."
                : "Leads arrive via the public intake form or are entered manually. Share your firm's intake URL to start collecting."}
            />
          </ContentCard>
        </div>
      ) : (
        <div className="mt-4">
          <ContentCard>
            <Table>
            <TableHeader>
              <TableRow>
                <TableHead><SortableHeader field="created_at" label="Created" /></TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Property</TableHead>
                <TableHead>Budget</TableHead>
                <TableHead><SortableHeader field="status" label="Status" /></TableHead>
                <TableHead>Assigned to</TableHead>
                <TableHead className="w-24 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</TableCell>
                  <TableCell>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.email}</div>
                  </TableCell>
                  <TableCell className="capitalize">{r.propertyType ?? "—"}</TableCell>
                  <TableCell>{r.budgetBand ?? "—"}</TableCell>
                  <TableCell><StatusPill status={r.status} /></TableCell>
                  <TableCell>{r.assignedToName ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    <Link href={`/dashboard/leads/${r.id}` as never} className="text-sm underline">Open</Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </ContentCard>
        </div>
      )}

      {rows.length > 0 && (
        <div className="mt-4">
          <PaginationBar rowsOnPage={rows.length} nextCursor={nextCursor} hasPrev={hasPrev} />
        </div>
      )}
    </>
  );
}

function StatusPill({ status }: { status: string }) {
  const color = ({
    new: "bg-blue-100 text-blue-900",
    qualified: "bg-green-100 text-green-900",
    quoted: "bg-amber-100 text-amber-900",
    won: "bg-purple-100 text-purple-900",
    lost: "bg-red-100 text-red-900",
  } as Record<string, string>)[status] ?? "bg-neutral-100 text-neutral-900";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${color}`}>{status}</span>;
}
