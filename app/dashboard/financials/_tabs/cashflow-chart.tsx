"use client";

import { useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";

export type DailyBucket = {
  date: string;
  inflowCents: number;
  outflowCents: number;
  cumulativeCents: number;
};

type Granularity = "daily" | "weekly" | "monthly";

type ChartPoint = {
  bucketKey: string;
  label: string;
  inflowCents: number;
  outflowCents: number;
  netCents: number;
  cumulativeCents: number;
};

function startOfWeekUtc(d: Date): Date {
  const day = d.getUTCDay();
  const diff = (day + 6) % 7; // Monday-start
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff));
}

function fmtDayLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-SG", { day: "2-digit", month: "short" });
}

function fmtMonthLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-SG", { month: "short", year: "2-digit" });
}

function fmtCompactSgd(cents: number): string {
  const abs = Math.abs(cents);
  const sign = cents < 0 ? "-" : "";
  if (abs >= 100_000_000) return `${sign}$${(abs / 100_000_000).toFixed(1)}M`;
  if (abs >= 100_000) return `${sign}$${(abs / 100_000).toFixed(1)}k`;
  if (abs >= 100) return `${sign}$${Math.round(abs / 100)}`;
  return `${sign}$${(abs / 100).toFixed(2)}`;
}

function bucketize(buckets: DailyBucket[], g: Granularity): ChartPoint[] {
  if (g === "daily") {
    return buckets.map((b) => ({
      bucketKey: b.date,
      label: fmtDayLabel(b.date),
      inflowCents: b.inflowCents,
      outflowCents: b.outflowCents,
      netCents: b.inflowCents - b.outflowCents,
      cumulativeCents: b.cumulativeCents,
    }));
  }
  // For weekly/monthly we sum inflow/outflow per group; cumulative = last day's cumulative in that group.
  const groups = new Map<string, { first: string; inflow: number; outflow: number; cumulative: number }>();
  const order: string[] = [];
  for (const b of buckets) {
    const d = new Date(b.date);
    const key =
      g === "weekly"
        ? startOfWeekUtc(d).toISOString().slice(0, 10)
        : `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
    const cur = groups.get(key);
    if (!cur) {
      order.push(key);
      groups.set(key, {
        first: key,
        inflow: b.inflowCents,
        outflow: b.outflowCents,
        cumulative: b.cumulativeCents,
      });
    } else {
      cur.inflow += b.inflowCents;
      cur.outflow += b.outflowCents;
      cur.cumulative = b.cumulativeCents; // last wins
    }
  }
  return order.map((k) => {
    const v = groups.get(k)!;
    return {
      bucketKey: k,
      label: g === "monthly" ? fmtMonthLabel(k) : fmtDayLabel(k),
      inflowCents: v.inflow,
      outflowCents: v.outflow,
      netCents: v.inflow - v.outflow,
      cumulativeCents: v.cumulative,
    };
  });
}

function CustomTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ChartPoint }> }) {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0]!.payload;
  return (
    <div className="rounded-md border border-border bg-popover p-3 text-xs shadow-md">
      <div className="mb-1 font-medium text-foreground">{p.label}</div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono tabular-nums">
        <span className="text-success">Inflows</span>
        <span className="text-right text-success">${centsToSgd(p.inflowCents)}</span>
        <span className="text-destructive">Outflows</span>
        <span className="text-right text-destructive">${centsToSgd(p.outflowCents)}</span>
        <span className={p.netCents >= 0 ? "text-success" : "text-destructive"}>Net</span>
        <span
          className={`text-right ${p.netCents >= 0 ? "text-success" : "text-destructive"}`}
        >
          ${centsToSgd(p.netCents)}
        </span>
        <span className="text-foreground">Cumulative</span>
        <span className="text-right text-foreground">${centsToSgd(p.cumulativeCents)}</span>
      </div>
    </div>
  );
}

export function CashflowChart({ buckets }: { buckets: DailyBucket[] }) {
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const data = useMemo(() => bucketize(buckets, granularity), [buckets, granularity]);

  if (buckets.length === 0) {
    return (
      <ContentCard>
        <ContentCardBody>
          <p className="text-sm text-muted-foreground">No daily buckets in snapshot to chart.</p>
        </ContentCardBody>
      </ContentCard>
    );
  }

  return (
    <ContentCard>
      <ContentCardHeader
        title="Cashflow projection"
        subtitle="Stacked inflow/outflow areas with cumulative cash position"
        action={
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
            {(["daily", "weekly", "monthly"] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={`rounded px-2 py-1 capitalize transition-colors ${
                  granularity === g
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        }
      />
      <ContentCardBody>
        <div className="h-72 w-full sm:h-96">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="cf-inflow" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(var(--success))" stopOpacity={0.6} />
                  <stop offset="95%" stopColor="hsl(var(--success))" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="cf-outflow" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(var(--destructive))" stopOpacity={0.6} />
                  <stop offset="95%" stopColor="hsl(var(--destructive))" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                tickLine={false}
                axisLine={{ stroke: "hsl(var(--border))" }}
                minTickGap={16}
              />
              <YAxis
                tickFormatter={(v: number) => fmtCompactSgd(v)}
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                tickLine={false}
                axisLine={{ stroke: "hsl(var(--border))" }}
                width={64}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ stroke: "hsl(var(--border))" }} />
              <Area
                type="monotone"
                dataKey="inflowCents"
                name="Inflows"
                stroke="hsl(var(--success))"
                strokeWidth={1.5}
                fill="url(#cf-inflow)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="outflowCents"
                name="Outflows"
                stroke="hsl(var(--destructive))"
                strokeWidth={1.5}
                fill="url(#cf-outflow)"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="cumulativeCents"
                name="Cumulative"
                stroke="hsl(var(--accent))"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </ContentCardBody>
    </ContentCard>
  );
}
