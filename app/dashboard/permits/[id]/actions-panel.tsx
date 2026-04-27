"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import {
  attachTemplateAction, changePermitStatusAction,
} from "../actions";
import type { PermitStatus } from "@/lib/db/schema";
import { PERMIT_STATUS_LABELS } from "@/lib/permits/transitions";
import type { PermitRow } from "@/lib/db/queries/permits";

const NEXT_STATUSES: Record<PermitStatus, PermitStatus[]> = {
  not_required: ["required_not_started"],
  required_not_started: ["drafting"],
  drafting: ["pending_internal_review", "submitted"],
  pending_internal_review: ["submitted", "drafting"],
  submitted: ["approved", "approved_with_conditions", "rejected"],
  approved: ["expired"],
  approved_with_conditions: ["expired"],
  rejected: ["resubmitted", "drafting"],
  resubmitted: ["submitted"],
  expired: ["resubmitted"],
  cancelled: [],
};

export function PermitActions({ permit, canEdit }: { permit: PermitRow; canEdit: boolean }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function attach() {
    setPending(true);
    try {
      const r = await attachTemplateAction(permit.id);
      if (r.ok) { toast.success("Template attached"); router.refresh(); }
      else toast.error("Couldn't attach", { description: "message" in r ? r.message : r.error });
    } finally { setPending(false); }
  }

  async function changeStatus(next: PermitStatus) {
    setPending(true);
    try {
      const r = await changePermitStatusAction(permit.id, next);
      if (r.ok) { toast.success(`Now ${PERMIT_STATUS_LABELS[next]}`); router.refresh(); }
      else toast.error("Transition refused", { description: "message" in r ? r.message : r.error });
    } finally { setPending(false); }
  }

  const allowed = NEXT_STATUSES[permit.status] ?? [];

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!permit.formTemplateId && (
        <Button size="sm" variant="outline" onClick={attach} disabled={pending || !canEdit}>
          {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Attach form template
        </Button>
      )}
      {allowed.map((next) => (
        <Button key={next} size="sm" variant="outline" disabled={pending || !canEdit}
          onClick={() => changeStatus(next)}>
          → {PERMIT_STATUS_LABELS[next]}
        </Button>
      ))}
      {!canEdit && <span className="text-xs text-muted-foreground">Read-only for your role.</span>}
    </div>
  );
}
