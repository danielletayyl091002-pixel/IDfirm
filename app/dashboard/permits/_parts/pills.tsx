import { PERMIT_STATUS_LABELS } from "@/lib/permits/transitions";
import type { PermitStatus } from "@/lib/db/schema";

export function StatusPill({ status }: { status: PermitStatus }) {
  const tone =
    status === "approved" || status === "approved_with_conditions" ? "bg-success/15 text-success" :
    status === "rejected" || status === "expired" ? "bg-destructive/15 text-destructive" :
    status === "submitted" ? "bg-blue-500/15 text-blue-600 dark:text-blue-400" :
    status === "required_not_started" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
    "bg-muted text-muted-foreground";
  return <span className={`rounded-full px-2 py-0.5 text-xs ${tone}`}>{PERMIT_STATUS_LABELS[status]}</span>;
}
