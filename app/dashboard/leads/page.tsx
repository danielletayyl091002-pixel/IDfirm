import { redirect } from "next/navigation";
import Link from "next/link";
import { Users } from "lucide-react";
import { eq } from "drizzle-orm";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { withFirm } from "@/lib/db/client";
import { firms, users as usersTbl } from "@/lib/db/schema";
import { listLeads, type LeadSort, listFirmUsers } from "@/lib/db/queries/leads";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { SortableHeader } from "@/components/ui/sortable-header";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { LeadsFilters } from "./leads-filters";
import { LeadStatusPill } from "./_parts/status-pill";
import { AddLeadDialog } from "./_parts/add-lead-dialog";
import { IntakeUrlDialog } from "./_parts/intake-url-dialog";

void usersTbl;

const ALLOWED_SORTS: readonly LeadSort[] = ["created_at:desc", "created_at:asc", "status:asc", "status:desc"];
function coerceSort(raw: string | undefined): LeadSort {
  return (raw && (ALLOWED_SORTS as readonly string[]).includes(raw)) ? (raw as LeadSort) : "created_at:desc";
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; propertyType?: string; sort?: string; cursor?: string }>;
}) {
  const session = await sessionWithRole().catch(() => null);
  if (!session) redirect("/login");
  const sp = await searchParams;
  const canAddLead = hasPermission(session, "LEAD_CREATE");

  // Firm slug for the public intake URL.
  const firmRow = await withFirm(session.firmId, async (tx) =>
    (await tx.select({ slug: firms.slug }).from(firms).where(eq(firms.id, session.firmId)))[0]);
  const firmSlug = firmRow?.slug ?? session.firmName.toLowerCase().replace(/\s+/g, "-");
  const firmUsers = canAddLead ? await listFirmUsers(session.firmId) : [];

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
        subtitle={<>{session.firmName} — public intake form available at <code className="rounded bg-muted px-1 py-0.5 text-xs">/intake/{firmSlug}</code></>}
        actions={
          <div className="flex items-center gap-2">
            <IntakeUrlDialog firmSlug={firmSlug} />
            {canAddLead && <AddLeadDialog users={firmUsers} />}
          </div>
        }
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
                : "Leads arrive via the public intake form or are entered manually."}
            />
            {!hasFilters && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2 pb-4">
                {canAddLead && <AddLeadDialog users={firmUsers} />}
                <IntakeUrlDialog firmSlug={firmSlug} />
              </div>
            )}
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
                  <TableCell><LeadStatusPill status={r.status} /></TableCell>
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

