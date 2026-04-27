import type { DisputeStatus, DisputeCategory } from "@/lib/db/schema";

const STATUS_TONE: Record<DisputeStatus, string> = {
  raised: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  under_review: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  response_drafted: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  resolved_amicable: "bg-success/15 text-success",
  escalated_to_casetrust: "bg-destructive/15 text-destructive",
  closed: "bg-muted text-muted-foreground",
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
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_TONE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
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
