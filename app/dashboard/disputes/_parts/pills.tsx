import type { DisputeStatus, DisputeCategory } from "@/lib/db/schema";
import { StatusPill as UiStatusPill } from "@/components/ui/status-pill";
import type { StatusTone } from "@/lib/ui/status-tone";

const STATUS_TONE_MAP: Record<DisputeStatus, StatusTone> = {
  raised: "pending",
  under_review: "info",
  response_drafted: "info",
  resolved_amicable: "success",
  escalated_to_casetrust: "destructive",
  closed: "muted",
};

const STATUS_LABEL: Record<DisputeStatus, string> = {
  raised: "Raised",
  under_review: "Under review",
  response_drafted: "Response drafted",
  resolved_amicable: "Resolved",
  escalated_to_casetrust: "Escalated",
  closed: "Closed",
};

export function StatusPill({ status }: { status: DisputeStatus }) {
  return <UiStatusPill tone={STATUS_TONE_MAP[status]} label={STATUS_LABEL[status]} />;
}

const CATEGORY_LABEL: Record<DisputeCategory, string> = {
  workmanship_quality: "Workmanship",
  delay: "Delay",
  payment: "Payment",
  scope_change: "Scope change",
  material_substitution: "Material",
  safety: "Safety",
  other: "Other",
};

export function CategoryPill({ category }: { category: DisputeCategory }) {
  return (
    <span className="rounded-full border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground">
      {CATEGORY_LABEL[category]}
    </span>
  );
}

export { STATUS_LABEL as DISPUTE_STATUS_LABEL, CATEGORY_LABEL as DISPUTE_CATEGORY_LABEL };
