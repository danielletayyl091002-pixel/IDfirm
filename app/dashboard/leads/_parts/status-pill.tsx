import { StatusPill as UiStatusPill } from "@/components/ui/status-pill";
import type { StatusTone } from "@/lib/ui/status-tone";

const TONE: Record<string, StatusTone> = {
  new: "info",
  qualified: "success",
  quoted: "pending",
  won: "vip",
  lost: "destructive",
};

export function LeadStatusPill({ status }: { status: string }) {
  return <UiStatusPill tone={TONE[status] ?? "muted"} label={status} />;
}
