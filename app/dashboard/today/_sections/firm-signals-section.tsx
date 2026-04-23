import type { TodayView } from "@/lib/db/queries/today-view";

function fmtMoneyCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function FirmSignalsSection({ metrics }: { metrics: NonNullable<TodayView["firmMetrics"]> }) {
  return (
    <section id="firm-signals" className="scroll-mt-20">
      <details className="rounded-2xl border bg-card shadow-sm">
        <summary className="cursor-pointer px-6 py-4 text-sm font-semibold">
          Firm signals
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            computed {new Date(metrics.computedAt).toLocaleTimeString()}
          </span>
        </summary>
        <div className="border-t px-6 py-4">
          <div className="grid gap-4 md:grid-cols-4">
            <Signal label="AR outstanding" value={fmtMoneyCents(metrics.arOutstandingCents)} />
            <Signal label="AR overdue" value={fmtMoneyCents(metrics.arOverdueCents)}
              tone={metrics.arOverdueCents > 0 ? "red" : undefined} />
            <Signal label="Projects slipping >7d" value={metrics.overdueProjectsCount}
              tone={metrics.overdueProjectsCount > 0 ? "red" : undefined} />
            <Signal label="Low-reliability vendors" value={metrics.vendorsNeedingAttention}
              tone={metrics.vendorsNeedingAttention > 0 ? "amber" : undefined} />
          </div>
        </div>
      </details>
    </section>
  );
}

function Signal({ label, value, tone }: { label: string; value: number | string; tone?: "red" | "amber" }) {
  const cls = tone === "red" ? "text-destructive" : tone === "amber" ? "text-amber-600 dark:text-amber-400" : "";
  return (
    <div className="rounded-lg border bg-background p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-1 font-serif text-xl font-semibold tabular-nums ${cls}`}>{value}</div>
    </div>
  );
}
