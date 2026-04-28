import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import type { arAgingPerClient } from "@/lib/db/schema";

type Row = {
  row: typeof arAgingPerClient.$inferSelect;
  clientName: string | null;
};

export function ARAgingTab({ rows }: { rows: Row[] }) {
  const sorted = [...rows].sort((a, b) =>
    Number(b.row.totalOutstandingCents) - Number(a.row.totalOutstandingCents));
  return (
    <ContentCard>
      <ContentCardHeader title="AR Aging" subtitle="Outstanding receivables per client by overdue bucket" />
      <ContentCardBody>
        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">No outstanding receivables.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead className="text-right">0-30</TableHead>
                  <TableHead className="text-right">31-60</TableHead>
                  <TableHead className="text-right">61-90</TableHead>
                  <TableHead className="text-right">90+</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Late?</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map(({ row: r, clientName }) => (
                  <TableRow key={r.clientId}>
                    <TableCell>{clientName ?? r.clientId.slice(0, 8)}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{centsToSgd(Number(r.bucket0_30Cents))}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{centsToSgd(Number(r.bucket31_60Cents))}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{centsToSgd(Number(r.bucket61_90Cents))}</TableCell>
                    <TableCell className={`text-right font-mono tabular-nums ${Number(r.bucket90PlusCents) > 0 ? "text-destructive" : ""}`}>
                      {centsToSgd(Number(r.bucket90PlusCents))}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums font-semibold">{centsToSgd(Number(r.totalOutstandingCents))}</TableCell>
                    <TableCell>{r.repeatLatePayer ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">Repeat</span> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
