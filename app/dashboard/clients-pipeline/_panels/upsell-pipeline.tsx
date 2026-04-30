import Link from "next/link";
import { Sparkles } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";

type Row = {
  id: string;
  clientId: string;
  status: string;
  title: string;
  estimatedValueCents: number | null;
  finalRevenueCents: number | null;
};

const KANBAN: Array<{ key: string; label: string }> = [
  { key: "identified", label: "Identified" },
  { key: "contacted", label: "Contacted" },
  { key: "qualified", label: "Qualified" },
  { key: "proposed", label: "Proposed" },
  { key: "won", label: "Won" },
  { key: "lost", label: "Lost" },
];

export function UpsellPipelinePanel({ rows }: { rows: Row[] }) {
  const byStatus = new Map<string, Row[]>();
  for (const r of rows) {
    const list = byStatus.get(r.status) ?? [];
    list.push(r);
    byStatus.set(r.status, list);
  }
  return (
    <ContentCard>
      <ContentCardHeader
        title={
          <span className="inline-flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <Sparkles className="h-4 w-4" /> Upsell pipeline
          </span>
        }
        subtitle={`${rows.length} opportunit${rows.length === 1 ? "y" : "ies"}`}
      />
      <ContentCardBody>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
          {KANBAN.map((col) => {
            const items = byStatus.get(col.key) ?? [];
            return (
              <div key={col.key} className="rounded-lg border bg-muted/30 p-2">
                <div className="mb-2 flex items-center justify-between text-[11px] uppercase tracking-wider text-muted-foreground">
                  <span>{col.label}</span>
                  <span className="tabular-nums">{items.length}</span>
                </div>
                <ul className="space-y-1.5">
                  {items.slice(0, 6).map((u) => (
                    <li key={u.id} className="rounded-md border bg-background p-2 text-xs">
                      <Link href={`/dashboard/clients/${u.clientId}?tab=upsell` as never} className="block font-medium text-primary hover:underline">
                        {u.title}
                      </Link>
                      {u.estimatedValueCents != null && (
                        <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                          {centsToSgd(u.estimatedValueCents)}
                        </div>
                      )}
                      {u.status === "won" && u.finalRevenueCents != null && (
                        <div className="mt-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                          {centsToSgd(u.finalRevenueCents)}
                        </div>
                      )}
                    </li>
                  ))}
                  {items.length === 0 && <li className="text-[11px] italic text-muted-foreground">—</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </ContentCardBody>
    </ContentCard>
  );
}
