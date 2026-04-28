import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import type { cashflowForecasts } from "@/lib/db/schema";
import { CashflowChart, type DailyBucket } from "./cashflow-chart";

type Snapshot = typeof cashflowForecasts.$inferSelect | null;

type Forecast = {
  net30Cents?: number; net60Cents?: number; net90Cents?: number;
  totalInflowCents?: number; totalOutflowCents?: number;
  buckets?: DailyBucket[];
};

export function CashflowTab({ snapshot }: { snapshot: Snapshot }) {
  if (!snapshot) {
    return (
      <ContentCard>
        <ContentCardBody>
          <p className="text-sm text-muted-foreground">No cashflow forecast yet. Run <code>pnpm tsx scripts/refresh-financial-metrics.ts</code>.</p>
        </ContentCardBody>
      </ContentCard>
    );
  }
  const f = (snapshot.forecastData as Forecast) ?? {};
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="30-day net" cents={f.net30Cents ?? 0} />
        <Stat label="60-day net" cents={f.net60Cents ?? 0} />
        <Stat label="90-day net" cents={f.net90Cents ?? 0} />
      </div>
      <ContentCard>
        <ContentCardHeader title="90-day forecast" subtitle={`Computed ${new Date(snapshot.computedAt as unknown as string).toLocaleString()}`} />
        <ContentCardBody>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Total inflow</div>
              <div className="font-mono tabular-nums text-emerald-700">{centsToSgd(f.totalInflowCents ?? 0)}</div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Total outflow</div>
              <div className="font-mono tabular-nums text-amber-700">{centsToSgd(f.totalOutflowCents ?? 0)}</div>
            </div>
          </div>
          {(f.buckets?.length ?? 0) > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">{f.buckets!.length} daily buckets stored in snapshot.</p>
          )}
        </ContentCardBody>
      </ContentCard>
      <CashflowChart buckets={f.buckets ?? []} />
    </div>
  );
}

function Stat({ label, cents }: { label: string; cents: number }) {
  const tone = cents >= 0 ? "text-emerald-700" : "text-destructive";
  return (
    <ContentCard>
      <ContentCardBody>
        <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className={`font-serif text-2xl font-semibold tabular-nums ${tone}`}>{centsToSgd(cents)}</div>
      </ContentCardBody>
    </ContentCard>
  );
}
