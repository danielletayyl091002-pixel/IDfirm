/**
 * Pure permit-status transition gates. No DB.
 *
 * Lifecycle: required_not_started → drafting → pending_internal_review →
 * submitted → approved | approved_with_conditions | rejected.
 * Any of those can land back at drafting via 'resubmitted', or be cancelled.
 * Approved/approved_with_conditions can move to expired when expiry_date passes.
 * not_required is a terminal/no-op state (used when initial detection finds nothing).
 */

import type { PermitStatus, PermitType } from "@/lib/db/schema";

const ALLOWED: Record<PermitStatus, PermitStatus[]> = {
  not_required: ["required_not_started", "cancelled"],
  required_not_started: ["drafting", "not_required", "cancelled"],
  drafting: ["pending_internal_review", "submitted", "cancelled"],
  pending_internal_review: ["drafting", "submitted", "cancelled"],
  submitted: [
    "approved",
    "approved_with_conditions",
    "rejected",
    "resubmitted",
    "cancelled",
  ],
  approved: ["expired", "resubmitted", "cancelled"],
  approved_with_conditions: ["expired", "resubmitted", "cancelled"],
  rejected: ["resubmitted", "drafting", "cancelled"],
  resubmitted: ["pending_internal_review", "submitted", "cancelled"],
  expired: ["resubmitted", "drafting", "cancelled"],
  cancelled: [],
};

export function canTransitionTo(
  current: PermitStatus,
  next: PermitStatus,
): { ok: true } | { ok: false; reason: string } {
  if (current === next) return { ok: false, reason: "already_in_status" };
  const allowed = ALLOWED[current] ?? [];
  if (!allowed.includes(next)) {
    return { ok: false, reason: `transition_not_allowed:${current}->${next}` };
  }
  return { ok: true };
}

export const PERMIT_STATUS_LABELS: Record<PermitStatus, string> = {
  not_required: "Not required",
  required_not_started: "Required — not started",
  drafting: "Drafting",
  pending_internal_review: "Pending internal review",
  submitted: "Submitted",
  approved: "Approved",
  approved_with_conditions: "Approved with conditions",
  rejected: "Rejected",
  resubmitted: "Resubmitted",
  expired: "Expired",
  cancelled: "Cancelled",
};

export const PERMIT_TYPE_LABELS: Record<PermitType, string> = {
  hdb_renovation_permit: "HDB Renovation Permit",
  hdb_permit_to_renovate: "HDB Permit to Renovate",
  bca_building_plan: "BCA Building Plan",
  bca_building_works: "BCA Building Works",
  mcst_approval: "MCST Approval",
  other: "Other",
};

/** Statuses that block phase progression into demolition. */
export const PERMIT_BLOCKING_STATUSES: PermitStatus[] = [
  "required_not_started",
  "rejected",
];
