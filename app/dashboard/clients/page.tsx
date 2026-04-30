import Link from "next/link";
import { redirect } from "next/navigation";
import { Users2, Sparkles } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { listClients } from "@/lib/db/queries/clients";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { TierPill } from "./_parts/tier-pill";

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; has_active?: string; upsell?: string }>;
}) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const rows = await listClients(s.firmId, {
    search: sp.q?.trim() || undefined,
    hasActive: sp.has_active === "1",
    upsell: sp.upsell === "1",
  });
  const searched = Boolean(sp.q?.trim() || sp.has_active === "1" || sp.upsell === "1");

  return (
    <div>
      <PageHeader
        title="Clients"
        subtitle="Every client — lifetime value, active projects, and re-engagement signals."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search name, email, phone…" className="w-80" />
        <FilterLink label="All" active={!sp.has_active && !sp.upsell} href="/dashboard/clients" />
        <FilterLink label="Has active project" active={sp.has_active === "1"} href="/dashboard/clients?has_active=1" />
        <FilterLink label="Upsell candidate" active={sp.upsell === "1"} href="/dashboard/clients?upsell=1" icon="sparkle" />
      </div>

      {rows.length === 0 ? (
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
              {rows.map((r) => (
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
