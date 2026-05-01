import { PERMIT_STATUS_LABELS } from "@/lib/permits/transitions";
import type { PermitStatus } from "@/lib/db/schema";
import { StatusPill as UiStatusPill } from "@/components/ui/status-pill";
import type { StatusTone } from "@/lib/ui/status-tone";

function toneFor(status: PermitStatus): StatusTone {
  if (status === "approved" || status === "approved_with_conditions") return "success";
  if (status === "rejected" || status === "expired") return "destructive";
  if (status === "submitted") return "info";
  if (status === "required_not_started") return "pending";
  return "muted";
}

export function StatusPill({ status }: { status: PermitStatus }) {
  return <UiStatusPill tone={toneFor(status)} label={PERMIT_STATUS_LABELS[status]} />;
}
