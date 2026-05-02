import { StatusPill as UiStatusPill } from "@/components/ui/status-pill";
import type { StatusTone } from "@/lib/ui/status-tone";
import type { ContractStatus } from "@/lib/db/schema";

const TONE: Record<ContractStatus, StatusTone> = {
  draft: "pending",
  sent: "info",
  signed: "success",
};

export function ContractStatusPill({ status }: { status: ContractStatus }) {
  return <UiStatusPill tone={TONE[status]} label={status} />;
}
