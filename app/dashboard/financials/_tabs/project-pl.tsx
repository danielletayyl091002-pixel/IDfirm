import Link from "next/link";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import type { projectFinancialMetrics } from "@/lib/db/schema";
import type { UserRole } from "@/lib/db/schema";

type Row = {
  m: typeof projectFinancialMetrics.$inferSelect;
  projectName: string | null;
  ownerUserId: string | null;
};

export function ProjectPLTab({
  rows, userId, role, canFull,
}: { rows: Row[]; userId: string; role: UserRole; canFull: boolean }) {
  const filtered = canFull || role === "owner" || role === "senior_designer" || role === "admin"
    ? rows
    : rows.filter((r) => r.ownerUserId === userId);

  const sorted = [...filtered].sort((a, b) =>
    (a.m.marginVariancePctBps ?? 0) - (b.m.marginVariancePctBps ?? 0));

  if (sorted.length === 0) {
    return (
      <ContentCard><ContentCardBody>
        <p className="text-sm text-muted-foreground">No project metrics yet.</p>
      </ContentCardBody></ContentCard>
    );
  }
  return (
    <ContentCard>
      <ContentCardHeader title="Project P&L" subtitle="Sorted by margin variance ASC (worst first)" />
      <ContentCardBody>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead className="text-right">Quoted margin</TableHead>
                <TableHead className="text-right">Actual margin</TableHead>
                <TableHead className="text-right">Variance</TableHead>
                <TableHead className="text-right">Variance %</TableHead>
                <TableHead className="text-right">% complete (cost)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((r) => {
                const pct = r.m.marginVariancePctBps;
                const tone = pct == null ? "" : pct < -1000 ? "text-destructive" : pct < 0 ? "text-amber-700" : "text-emerald-700";
                const completePct = (r.m.quotedCostCents ?? 0) > 0
                  ? Math.round((Number(r.m.actualCostCents) / Number(r.m.quotedCostCents)) * 100)
                  : 0;
                return (
                  <TableRow key={r.m.projectId}>
                    <TableCell>
                      <Link href={`/dashboard/projects/${r.m.projectId}?tab=job-costing` as never} className="text-primary hover:underline">
                        {r.projectName ?? r.m.projectId.slice(0, 8)}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{centsToSgd(Number(r.m.quotedMarginCents))}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{centsToSgd(Number(r.m.actualMarginCents))}</TableCell>
                    <TableCell className={`text-right font-mono tabular-nums ${tone}`}>{centsToSgd(Number(r.m.marginVarianceCents))}</TableCell>
                    <TableCell className={`text-right font-mono tabular-nums ${tone}`}>{pct == null ? "—" : `${(pct / 100).toFixed(1)}%`}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{completePct}%</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </ContentCardBody>
    </ContentCard>
  );
}
