import type { SubcontractorStatus } from "@/lib/db/schema";

export function StatusPill({ status }: { status: SubcontractorStatus }) {
  const tone =
    status === "active" ? "bg-success/15 text-success" :
    status === "blacklisted" ? "bg-destructive/15 text-destructive" :
    status === "pending_review" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
    "bg-muted text-muted-foreground";
  return <span className={`rounded-full px-2 py-0.5 text-xs ${tone}`}>{status.replace(/_/g, " ")}</span>;
}

export function ReliabilityPill({ bps }: { bps: number | null }) {
  if (bps === null) return <span className="text-xs text-muted-foreground">—</span>;
  const tone =
    bps >= 7000 ? "bg-success/15 text-success" :
    bps >= 4000 ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
    "bg-destructive/15 text-destructive";
  return <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${tone}`}>{(bps / 100).toFixed(0)}%</span>;
}
