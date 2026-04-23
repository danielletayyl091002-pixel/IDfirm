"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, X, Loader2, Clock, UserCircle2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { centsToSgd } from "@/lib/utils";
import type { ApprovalRow } from "@/lib/db/queries/approvals";
import { approveRequestAction, rejectRequestAction, cancelApprovalAction } from "./actions";

/** Per-entity-type link to the original record so the reviewer can audit. */
function entityLink(entityType: string, entityId: string): string {
  switch (entityType) {
    case "quote":
    case "variation":    return `/dashboard/quotes/${entityId}`;
    case "payment_run":  return `/dashboard/procurement/payment-runs/${entityId}`;
    default:             return `/dashboard/approvals`; // no specific destination yet
  }
}

export function ApprovalCard({ approval, currentUserId, canReview }: {
  approval: ApprovalRow; currentUserId: string; canReview: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const isMyRequest = approval.requestedByUserId === currentUserId;
  const canCancel = isMyRequest && approval.status === "pending";

  async function approve() {
    setPending(true);
    try {
      const res = await approveRequestAction(approval.id, approval.entityType);
      if (res.ok) { toast.success("Approved"); router.refresh(); }
      else toast.error("Couldn't approve", {
        description: "message" in res ? res.message : res.error,
      });
    } finally { setPending(false); }
  }
  async function cancel() {
    setPending(true);
    try {
      const res = await cancelApprovalAction(approval.id);
      if (res.ok) { toast.success("Request cancelled"); router.refresh(); }
      else toast.error("Couldn't cancel");
    } finally { setPending(false); }
  }

  const ctx = approval.approvalContext;
  const totalCents = typeof ctx.totalCents === "number" ? ctx.totalCents : null;
  const marginBps = typeof ctx.marginPctBps === "number" ? ctx.marginPctBps : null;

  return (
    <ContentCard>
      <ContentCardBody>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={approval.status} />
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {approval.entityType.replace("_", " ")}
              </span>
              <Link
                href={entityLink(approval.entityType, approval.entityId) as never}
                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                Open
              </Link>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <UserCircle2 className="h-3 w-3" />
                {approval.requesterName ?? "Unknown"}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="h-3 w-3" />
                {new Date(approval.requestedAt).toLocaleString()}
              </span>
              {totalCents != null && (
                <span className="font-mono tabular-nums">{centsToSgd(totalCents)}</span>
              )}
              {marginBps != null && (
                <span className="tabular-nums">margin {(marginBps / 100).toFixed(1)}%</span>
              )}
            </div>
            {approval.status === "rejected" && approval.rejectionReason && (
              <div className="mt-2 rounded-md border-l-2 border-destructive bg-destructive/10 p-2 text-xs">
                <b>Rejected:</b> {approval.rejectionReason}
              </div>
            )}
            {approval.reviewedAt && (
              <div className="mt-1 text-[11px] text-muted-foreground">
                Reviewed {new Date(approval.reviewedAt).toLocaleString()}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {canReview && (
              <>
                <Button size="sm" onClick={approve} disabled={pending}>
                  {pending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                  <Check className="mr-1 h-3.5 w-3.5" />Approve
                </Button>
                <Button size="sm" variant="outline" onClick={() => setRejectOpen(true)} disabled={pending}>
                  <X className="mr-1 h-3.5 w-3.5" />Reject
                </Button>
              </>
            )}
            {canCancel && (
              <Button size="sm" variant="outline" onClick={cancel} disabled={pending}>Cancel request</Button>
            )}
          </div>
        </div>

        {rejectOpen && (
          <RejectDialog
            approvalId={approval.id}
            entityType={approval.entityType}
            onClose={(rejected) => { setRejectOpen(false); if (rejected) router.refresh(); }}
          />
        )}
      </ContentCardBody>
    </ContentCard>
  );
}

function StatusBadge({ status }: { status: ApprovalRow["status"] }) {
  const cls = ({
    pending:   "bg-warning/20 text-warning-foreground",
    approved:  "bg-success/15 text-success",
    rejected:  "bg-destructive/15 text-destructive",
    cancelled: "bg-muted text-muted-foreground",
  } as const)[status];
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${cls}`}>{status}</span>;
}

function RejectDialog({ approvalId, entityType, onClose }: {
  approvalId: string; entityType: string; onClose: (rejected: boolean) => void;
}) {
  const [reason, setReason] = React.useState("");
  const [pending, setPending] = React.useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return;
    setPending(true);
    try {
      const res = await rejectRequestAction(approvalId, entityType, reason.trim());
      if (res.ok) { toast.success("Rejected"); onClose(true); }
      else toast.error("Couldn't reject", { description: "message" in res ? res.message : res.error });
    } finally { setPending(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(false); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reject approval request</DialogTitle>
          <DialogDescription>Provide a reason — the requester sees this in their My Requests view.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <Label>Reason</Label>
            <textarea
              value={reason} onChange={(e) => setReason(e.target.value)}
              rows={3} maxLength={2000} autoFocus required
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="Margin too low — revisit unit prices on carpentry lines."
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onClose(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" variant="destructive" disabled={pending || !reason.trim()}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Reject
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
