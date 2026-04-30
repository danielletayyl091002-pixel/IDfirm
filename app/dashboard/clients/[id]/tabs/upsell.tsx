import { Sparkles } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { CreateUpsellButton, UpsellActionsRow } from "../_dialogs/upsell-actions";
import type { UpsellStatus } from "@/lib/db/schema";

type Upsell = {
  id: string;
  clientId: string;
  status: string;
  source: string;
  title: string;
  description: string | null;
  estimatedValueCents: number | null;
  finalRevenueCents: number | null;
  identifiedAt: string | Date;
};

const KANBAN: Array<{ key: UpsellStatus; label: string }> = [
  { key: "identified", label: "Identified" },
  { key: "contacted", label: "Contacted" },
  { key: "qualified", label: "Qualified" },
  { key: "proposed", label: "Proposed" },
  { key: "won", label: "Won" },
  { key: "lost", label: "Lost" },
];

export function UpsellTab({
  clientId, upsells, canManage,
}: { clientId: string; upsells: Upsell[]; canManage: boolean }) {
  const byStatus = new Map<string, Upsell[]>();
  for (const u of upsells) {
    const list = byStatus.get(u.status) ?? [];
    list.push(u);
    byStatus.set(u.status, list);
  }

  return (
    <div className="space-y-6">
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500" /> Upsell pipeline
            </span>
          }
          subtitle={`${upsells.length} opportunit${upsells.length === 1 ? "y" : "ies"}`}
          action={canManage ? <CreateUpsellButton clientId={clientId} /> : undefined}
        />
        <ContentCardBody>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {KANBAN.map((col) => {
              const items = byStatus.get(col.key) ?? [];
              return (
                <div key={col.key} className="rounded-lg border bg-muted/30 p-2">
                  <div className="mb-2 flex items-center justify-between text-[11px] uppercase tracking-wider text-muted-foreground">
                    <span>{col.label}</span>
                    <span className="tabular-nums">{items.length}</span>
                  </div>
                  <ul className="space-y-1.5">
                    {items.map((u) => (
                      <li key={u.id} className="rounded-md border bg-background p-2 text-xs">
                        <div className="font-medium">{u.title}</div>
                        {u.estimatedValueCents != null && (
                          <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {centsToSgd(u.estimatedValueCents)}
                          </div>
                        )}
                        {u.status === "won" && u.finalRevenueCents != null && (
                          <div className="mt-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                            won {centsToSgd(u.finalRevenueCents)}
                          </div>
                        )}
                      </li>
                    ))}
                    {items.length === 0 && (
                      <li className="text-[11px] text-muted-foreground italic">—</li>
                    )}
                  </ul>
                </div>
              );
            })}
          </div>
        </ContentCardBody>
      </ContentCard>

      <ContentCard>
        <ContentCardHeader title="All opportunities" subtitle="Click status / Won / Lost / Convert" />
        <ContentCardBody>
          {upsells.length === 0 ? (
            <p className="text-sm text-muted-foreground">No opportunities yet.</p>
          ) : (
            <ul className="space-y-2">
              {upsells.map((u) => (
                <li key={u.id} className="rounded-md border bg-background p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium">{u.title}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        Source: {u.source} · {new Date(u.identifiedAt).toLocaleDateString()}
                        {u.estimatedValueCents != null && ` · est ${centsToSgd(u.estimatedValueCents)}`}
                      </div>
                    </div>
                    {canManage && u.status !== "won" && u.status !== "lost" && (
                      <UpsellActionsRow oppId={u.id} clientId={clientId} currentStatus={u.status as UpsellStatus} />
                    )}
                  </div>
                  {u.description && <p className="mt-1 text-xs text-muted-foreground">{u.description}</p>}
                </li>
              ))}
            </ul>
          )}
        </ContentCardBody>
      </ContentCard>
    </div>
  );
}
