"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, X, Loader2, Clock, UserCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { approveFromTodayAction, rejectFromTodayAction } from "../actions";
import type { TodayView } from "@/lib/db/queries/today-view";

export function ApprovalsSection({ rows }: { rows: TodayView["pendingApprovalsToReview"] }) {
  if (rows.length === 0) return null;
  return (
    <section id="approvals" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader title="Approvals awaiting you" subtitle={`${rows.length} pending review`} />
        <ContentCardBody>
          <ul className="space-y-3">
            {rows.map((a) => <ApprovalRow key={a.id} approval={a} />)}
          </ul>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

function ApprovalRow({ approval }: { approval: TodayView["pendingApprovalsToReview"][number] }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function approve() {
    setPending(true);
    try {
      const res = await approveFromTodayAction(approval.id, approval.entityType);
      if (res.ok) { toast.success("Approved"); router.refresh(); }
      else toast.error("Couldn't approve", { description: "message" in res ? res.message : res.error });
    } finally { setPending(false); }
  }
  async function reject() {
    const reason = window.prompt("Rejection reason?");
    if (!reason || !reason.trim()) return;
    setPending(true);
    try {
      const res = await rejectFromTodayAction(approval.id, approval.entityType, reason.trim());
      if (res.ok) { toast.success("Rejected"); router.refresh(); }
      else toast.error("Couldn't reject", { description: "message" in res ? res.message : res.error });
    } finally { setPending(false); }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            {approval.entityType.replace(/_/g, " ")}
          </span>
          <span className="inline-flex items-center gap-1"><UserCircle2 className="h-3 w-3" />{approval.requesterName ?? "Unknown"}</span>
          <span className="inline-flex items-center gap-1 tabular-nums"><Clock className="h-3 w-3" />{new Date(approval.requestedAt).toLocaleString()}</span>
        </div>
        <div className="mt-1 text-sm font-medium">{approval.entityTitle}</div>
        <div className="text-xs text-muted-foreground">{approval.contextSummary}</div>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={approve} disabled={pending}>
          {pending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}<Check className="mr-1 h-3.5 w-3.5" />Approve
        </Button>
        <Button size="sm" variant="outline" onClick={reject} disabled={pending}>
          <X className="mr-1 h-3.5 w-3.5" />Reject
        </Button>
      </div>
    </li>
  );
}
