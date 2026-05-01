import Link from "next/link";
import { redirect } from "next/navigation";
import { Users2, Sparkles } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { listClients } from "@/lib/db/queries/clients";
import { listVIPAttention } from "@/lib/db/queries/client-lifecycle";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { TierPill } from "./_parts/tier-pill";
import { TierFilter, SortToggle } from "./_parts/tier-filter";
import { VIPAttentionCallout } from "./_parts/vip-attention";
import { AddClientDialog } from "./_parts/add-client-dialog";

const TIER_RANK: Record<string, number> = { vip: 0, standard: 1, one_off: 2, prospect: 3 };

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; has_active?: string; upsell?: string; tier?: string; sort?: string }>;
}) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  const canCreate = hasPermission(s, "CLIENT_CREATE");
  const canEditRelationshipNotes = hasPermission(s, "CLIENT_RELATIONSHIP_NOTES_EDIT");
  const sp = await searchParams;
  const tierFilter = (sp.tier ?? "").trim().toLowerCase();
  const validTier = ["vip", "standard", "one_off", "prospect"].includes(tierFilter) ? tierFilter : "";
  const sortKey = sp.sort === "lifetime" ? "lifetime" : "tier";

  const [rows, vipAttention] = await Promise.all([
    listClients(s.firmId, {
      search: sp.q?.trim() || undefined,
      hasActive: sp.has_active === "1",
      upsell: sp.upsell === "1",
    }),
    listVIPAttention(s.firmId, { limit: 50 }),
  ]);

  const filtered = validTier ? rows.filter((r) => r.tier === validTier) : rows;
  const sorted = [...filtered].sort((a, b) => {
    if (sortKey === "tier") {
      const ra = TIER_RANK[a.tier] ?? 9;
      const rb = TIER_RANK[b.tier] ?? 9;
      if (ra !== rb) return ra - rb;
      return b.lifetimeValueCents - a.lifetimeValueCents;
    }
    return b.lifetimeValueCents - a.lifetimeValueCents;
  });

  const searched = Boolean(sp.q?.trim() || sp.has_active === "1" || sp.upsell === "1" || validTier);

  return (
    <div>
      <PageHeader
        title="Clients"
        subtitle="Every client — lifetime value, active projects, and re-engagement signals."
        actions={canCreate && (
          <AddClientDialog
            existingClients={rows.map((r) => ({ id: r.id, name: r.name }))}
            canEditRelationshipNotes={canEditRelationshipNotes}
          />
        )}
      />

      <VIPAttentionCallout
        rows={vipAttention.slice(0, 5)}
        total={vipAttention.length}
        viewAllHref="/dashboard/clients-pipeline"
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search name, email, phone…" className="w-80" />
        <FilterLink label="All" active={!sp.has_active && !sp.upsell} href="/dashboard/clients" />
        <FilterLink label="Has active project" active={sp.has_active === "1"} href="/dashboard/clients?has_active=1" />
        <FilterLink label="Upsell candidate" active={sp.upsell === "1"} href="/dashboard/clients?upsell=1" icon="sparkle" />
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <TierFilter
          current={validTier}
          search={sp.q}
          hasActive={sp.has_active}
          upsell={sp.upsell}
          sort={sortKey === "tier" ? undefined : sortKey}
        />
        <SortToggle
          current={sortKey}
          search={sp.q}
          hasActive={sp.has_active}
          upsell={sp.upsell}
          tier={validTier}
        />
      </div>

      {sorted.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={Users2}
            title={searched ? "No clients match these filters" : "No clients yet"}
            description={searched
              ? "Try a different search or clear the filters."
              : "Clients are created automatically when a lead becomes a project, or manually from a project."}
          />
        </ContentCard>
      ) : (
        <ContentCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead className="text-right">Lifetime value</TableHead>
                <TableHead className="text-right">Active</TableHead>
                <TableHead className="text-right">Total projects</TableHead>
                <TableHead>Last interaction</TableHead>
                <TableHead>Signal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <span className="inline-flex items-center gap-2">
                      <Link href={`/dashboard/clients/${r.id}` as never} className="font-medium text-primary underline-offset-2 hover:underline">{r.name}</Link>
                      <TierPill tier={r.tier} />
                    </span>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    <div>{r.email ?? "—"}</div>
                    <div>{r.phone ?? "—"}</div>
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {r.lifetimeValueCents > 0 ? centsToSgd(r.lifetimeValueCents) : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.activeProjectCount}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.totalProjectCount}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {r.daysSinceLastInteraction != null ? `${r.daysSinceLastInteraction}d ago` : "—"}
                  </TableCell>
                  <TableCell>
                    {r.upsellCandidate && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent/25 px-2 py-0.5 text-[10px] font-medium text-accent-foreground">
                        <Sparkles className="h-2.5 w-2.5" />upsell
                      </span>
                    )}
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

function FilterLink({ label, active, href, icon }: { label: string; active: boolean; href: string; icon?: "sparkle" }) {
  return (
    <Link
      href={href as never}
      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors ${
        active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon === "sparkle" && <Sparkles className="h-3 w-3" />}
      {label}
    </Link>
  );
}
