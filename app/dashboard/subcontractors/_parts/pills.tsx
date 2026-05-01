import type { SubcontractorStatus } from "@/lib/db/schema";
import { StatusPill as UiStatusPill } from "@/components/ui/status-pill";
import type { StatusTone } from "@/lib/ui/status-tone";

function toneFor(status: SubcontractorStatus): StatusTone {
  if (status === "active") return "success";
  if (status === "blacklisted") return "destructive";
  if (status === "pending_review") return "pending";
  return "muted";
}

export function StatusPill({ status }: { status: SubcontractorStatus }) {
  return <UiStatusPill tone={toneFor(status)} label={status.replace(/_/g, " ")} />;
}

export function ReliabilityPill({ bps }: { bps: number | null }) {
  if (bps === null) return <span className="font-mono text-xs text-muted-foreground">—</span>;
  const tone: StatusTone = bps >= 7000 ? "success" : bps >= 4000 ? "pending" : "destructive";
  return (
    <UiStatusPill
      tone={tone}
      className="font-mono tabular-nums"
      label={`${(bps / 100).toFixed(0)}%`}
    />
  );
}
