import { StatusPill as UiStatusPill } from "@/components/ui/status-pill";
import type { StatusTone } from "@/lib/ui/status-tone";
import type { InvoiceStatus } from "@/lib/db/schema";

const TONE: Record<InvoiceStatus, StatusTone> = {
  draft: "pending",
  sent: "info",
  paid: "success",
  cancelled: "muted",
};

export function InvoiceStatusPill({ status, isOverdue }: { status: InvoiceStatus; isOverdue?: boolean }) {
  if (isOverdue) return <UiStatusPill tone="destructive" label="overdue" />;
  return <UiStatusPill tone={TONE[status]} label={status} />;
}
