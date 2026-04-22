import * as React from "react";
import { type LucideIcon, TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * KPI card used on the dashboard landing. Big number + label + optional
 * trend indicator. Tabular-nums keeps columns of figures aligned.
 *
 * The big number uses font-serif for a luxury signal (per design brief).
 * If Geist is the default sans, we rely on the system serif stack; no
 * new font dep.
 */
export function StatCard({
  label,
  value,
  icon: Icon,
  trend,
  hint,
  className,
}: {
  label: string;
  value: React.ReactNode;
  icon?: LucideIcon;
  /** Positive = green, negative = red, zero = muted. */
  trend?: { deltaPct: number; label?: string };
  hint?: string;
  className?: string;
}) {
  const TrendIcon = trend && trend.deltaPct < 0 ? TrendingDown : TrendingUp;
  const trendColor =
    !trend || trend.deltaPct === 0 ? "text-muted-foreground" :
    trend.deltaPct > 0 ? "text-success" : "text-destructive";

  return (
    <div className={cn("rounded-2xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-md", className)}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
      </div>
      <div className="mt-3 font-serif text-3xl font-semibold tabular-nums tracking-tight">{value}</div>
      <div className="mt-2 flex items-center gap-2 text-xs">
        {trend && (
          <span className={cn("inline-flex items-center gap-0.5 font-medium", trendColor)}>
            <TrendIcon className="h-3 w-3" />
            {trend.deltaPct > 0 ? "+" : ""}{trend.deltaPct.toFixed(1)}%
            {trend.label && <span className="text-muted-foreground">{" · " + trend.label}</span>}
          </span>
        )}
        {!trend && hint && <span className="text-muted-foreground">{hint}</span>}
      </div>
    </div>
  );
}
