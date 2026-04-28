import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import type { vendorConcentration, subcontractorConcentration } from "@/lib/db/schema";

type VRow = { row: typeof vendorConcentration.$inferSelect; vendorName: string | null };
type SRow = { row: typeof subcontractorConcentration.$inferSelect; subName: string | null };

export function ConcentrationTab({ vendors, subs }: { vendors: VRow[]; subs: SRow[] }) {
  return (
    <div className="space-y-4">
      <ConcentrationCard title="Vendor concentration" rows={vendors.map((r) => ({
        id: r.row.vendorId, name: r.vendorName, ytd: Number(r.row.ytdSpendCents),
        pctBps: r.row.ytdSpendPctBps, isRisk: r.row.isConcentrationRisk,
      }))} />
      <ConcentrationCard title="Subcontractor concentration" rows={subs.map((r) => ({
        id: r.row.subcontractorId, name: r.subName, ytd: Number(r.row.ytdSpendCents),
        pctBps: r.row.ytdSpendPctBps, isRisk: r.row.isConcentrationRisk,
      }))} />
    </div>
  );
}

type FlatRow = { id: string; name: string | null; ytd: number; pctBps: number; isRisk: boolean };

function ConcentrationCard({ title, rows }: { title: string; rows: FlatRow[] }) {
  const sorted = [...rows].sort((a, b) => b.pctBps - a.pctBps);
  const risks = sorted.filter((r) => r.isRisk).length;
  return (
    <ContentCard>
      <ContentCardHeader title={title} subtitle={`${risks} flagged at >30% YTD spend`} />
      <ContentCardBody>
        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">No YTD spend recorded.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Counterparty</TableHead>
                <TableHead className="text-right">YTD spend</TableHead>
                <TableHead className="text-right">% of total</TableHead>
                <TableHead>Risk</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.name ?? r.id.slice(0, 8)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{centsToSgd(r.ytd)}</TableCell>
                  <TableCell className={`text-right font-mono tabular-nums ${r.isRisk ? "text-destructive font-semibold" : ""}`}>
                    {(r.pctBps / 100).toFixed(1)}%
                  </TableCell>
                  <TableCell>{r.isRisk ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">&gt;30%</span> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
