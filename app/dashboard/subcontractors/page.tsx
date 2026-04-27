import Link from "next/link";
import { redirect } from "next/navigation";
import { Hammer, AlertTriangle } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { listSubcontractors } from "@/lib/db/queries/subcontractors";
import { listAssignments } from "@/lib/db/queries/subcontractor-assignments";
import { getMetrics } from "@/lib/db/queries/subcontractor-metrics";
import { listCompliance } from "@/lib/db/queries/subcontractor-compliance";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Trade, SubcontractorStatus } from "@/lib/db/schema";

const TRADES: Trade[] = [
  "carpentry", "tiling", "painting", "electrical", "plumbing",
  "ceiling_partition", "glasswork", "aircon_mep", "general", "specialist",
];
const STATUSES: SubcontractorStatus[] = ["active", "inactive", "blacklisted", "pending_review"];

export const dynamic = "force-dynamic";

export default async function SubcontractorsPage({
  searchParams,
}: { searchParams: Promise<{ status?: string; trade?: string; preferred?: string; expiring?: string; q?: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "SUBCONTRACTOR_VIEW")) redirect("/dashboard");

  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as SubcontractorStatus) ? sp.status as SubcontractorStatus : undefined;
  const trade = TRADES.includes(sp.trade as Trade) ? sp.trade as Trade : undefined;
  const preferred = sp.preferred === "1" ? true : undefined;
  const expiring = sp.expiring === "30" ? 30 : undefined;

  const rows = await listSubcontractors(s.firmId, {
    status, trade, preferred, search: sp.q?.trim() || undefined,
    expiringComplianceWithinDays: expiring,
  });

  // Fetch supplementary metrics + assignment counts + expiring compliance per row.
  const enriched = await Promise.all(rows.map(async (r) => {
    const [m, assignments, compliance] = await Promise.all([
      getMetrics(s.firmId, r.id),
      listAssignments(s.firmId, { subcontractorId: r.id }),
      listCompliance(s.firmId, r.id),
    ]);
    const activeCount = assignments.filter((a) => a.status === "proposed" || a.status === "engaged").length;
    const lastEngaged = assignments
      .filter((a) => a.status === "engaged" || a.status === "completed")
      .map((a) => a.approvedAt ?? a.completedAt)
      .filter(Boolean)
      .sort()
      .pop() ?? null;
    const expiringCount = compliance.filter((c) => c.status === "expiring" || c.status === "expired").length;
    return { row: r, metrics: m, activeCount, lastEngaged, expiringCount };
  }));

  return (
    <div>
      <PageHeader
        title="Subcontractors"
        subtitle="Roster, trades, rate cards, assignments, compliance."
      />

      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <FilterPill label="All status" k="status" v={null} active={!status} />
        {STATUSES.map((st) => (
          <FilterPill key={st} label={st.replace(/_/g, " ")} k="status" v={st} active={status === st} />
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <FilterPill label="All trades" k="trade" v={null} active={!trade} />
        {TRADES.map((t) => (
          <FilterPill key={t} label={t.replace(/_/g, " ")} k="trade" v={t} active={trade === t} />
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <FilterPill label="Preferred" k="preferred" v="1" active={preferred === true} />
        <FilterPill label="Expiring compliance" k="expiring" v="30" active={expiring === 30} />
        <Link href="/dashboard/subcontractors/calendar" className="rounded-full border px-3 py-1 text-muted-foreground hover:text-foreground">
          Calendar →
        </Link>
      </div>

      {enriched.length === 0 ? (
        <ContentCard>
          <EmptyState icon={Hammer} title="No subcontractors match" description="Adjust filters or add a new sub." />
        </ContentCard>
      ) : (
        <ContentCard padded={false}>
          <ContentCardBody padded={false}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Trades</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Reliability</TableHead>
                  <TableHead className="text-right">Active</TableHead>
                  <TableHead>Compliance</TableHead>
                  <TableHead>Last engaged</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {enriched.map(({ row, metrics, activeCount, lastEngaged, expiringCount }) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Link href={`/dashboard/subcontractors/${row.id}`} className="text-primary hover:underline">
                        {row.preferred && <span className="mr-1 text-amber-500">★</span>}
                        {row.name}
                      </Link>
                      {row.companyName && <div className="text-xs text-muted-foreground">{row.companyName}</div>}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {row.trades.slice(0, 3).map((t) => (
                          <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-[10px]">{t}</span>
                        ))}
                        {row.trades.length > 3 && (
                          <span className="text-[10px] text-muted-foreground">+{row.trades.length - 3}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell><StatusPill status={row.status} /></TableCell>
                    <TableCell><ReliabilityPill bps={metrics?.reliabilityScoreBps ?? null} /></TableCell>
                    <TableCell className="text-right tabular-nums">{activeCount}</TableCell>
                    <TableCell>
                      {expiringCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="h-3 w-3" /> {expiringCount}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {lastEngaged ? new Date(lastEngaged).toLocaleDateString() : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ContentCardBody>
        </ContentCard>
      )}
    </div>
  );
}

function FilterPill({ label, k, v, active }: { label: string; k: string; v: string | null; active: boolean }) {
  const sp = new URLSearchParams();
  if (v) sp.set(k, v);
  return (
    <Link
      href={`/dashboard/subcontractors?${sp.toString()}`}
      className={`rounded-full border px-3 py-1 transition-colors ${
        active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}

export function StatusPill({ status }: { status: SubcontractorStatus }) {
  const tone =
    status === "active" ? "bg-success/15 text-success" :
    status === "blacklisted" ? "bg-destructive/15 text-destructive" :
    status === "pending_review" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
    "bg-muted text-muted-foreground";
  return <span className={`rounded-full px-2 py-0.5 text-xs ${tone}`}>{status.replace(/_/g, " ")}</span>;
}

export function ReliabilityPill({ bps }: { bps: number | null }) {
  if (bps === null) return <span className="text-xs text-muted-foreground">—</span>;
  const tone =
    bps >= 7000 ? "bg-success/15 text-success" :
    bps >= 4000 ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
    "bg-destructive/15 text-destructive";
  return <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${tone}`}>{(bps / 100).toFixed(0)}%</span>;
}
