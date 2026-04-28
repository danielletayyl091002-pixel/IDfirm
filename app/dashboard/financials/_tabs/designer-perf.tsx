import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import type { projectFinancialMetrics } from "@/lib/db/schema";

type Row = {
  m: typeof projectFinancialMetrics.$inferSelect;
  projectName: string | null;
  ownerUserId: string | null;
};

export function DesignerPerfTab({ rows }: { rows: Row[] }) {
  // Aggregate per owner.
  const agg = new Map<string, { count: number; quoted: number; actual: number; variance: number }>();
  for (const r of rows) {
    if (!r.ownerUserId) continue;
    const cur = agg.get(r.ownerUserId) ?? { count: 0, quoted: 0, actual: 0, variance: 0 };
    cur.count++;
    cur.quoted += Number(r.m.quotedMarginCents);
    cur.actual += Number(r.m.actualMarginCents);
    cur.variance += Number(r.m.marginVarianceCents);
    agg.set(r.ownerUserId, cur);
  }
  const list = [...agg.entries()].sort((a, b) => a[1].variance - b[1].variance);
  return (
    <ContentCard>
      <ContentCardHeader title="Designer performance" subtitle="Avg quoted/actual margin and variance per project owner" />
      <ContentCardBody>
        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground">No project owners with metrics yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Designer</TableHead>
                <TableHead className="text-right">Projects</TableHead>
                <TableHead className="text-right">Avg quoted margin</TableHead>
                <TableHead className="text-right">Avg actual margin</TableHead>
                <TableHead className="text-right">Variance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map(([uid, a]) => (
                <TableRow key={uid}>
                  <TableCell className="font-mono text-xs">{uid.slice(0, 8)}…</TableCell>
                  <TableCell className="text-right tabular-nums">{a.count}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{centsToSgd(Math.round(a.quoted / a.count))}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{centsToSgd(Math.round(a.actual / a.count))}</TableCell>
                  <TableCell className={`text-right font-mono tabular-nums ${a.variance < 0 ? "text-destructive" : "text-emerald-700"}`}>{centsToSgd(a.variance)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
