"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Send, ShieldCheck, Check, X, RefreshCw, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import {
  markQuoteAsSentAction,
  markQuoteAcceptedAction,
  markQuoteRejectedAction,
  reopenQuoteAction,
} from "../actions";
import { submitQuoteForApprovalAction } from "@/app/dashboard/approvals/actions";

type QuoteStatus = "draft" | "pending_approval" | "approved" | "sent" | "viewed" | "accepted" | "rejected" | "expired";

export function QuoteStatusBar(props: {
  quoteId: string;
  status: QuoteStatus;
  portalToken: string | null;
  sentAt: string | null;
  expiresAt: string | null;
  acceptedAt: string | null;
  /** Role comes from the detail page so we can expose Submit-for-approval
   *  only to designers (senior / owner skip the approval step). */
  canSendDirectly?: boolean;
  /** Permission-gated; when true, show Convert-to-project on accepted quotes. */
  canConvertToProject?: boolean;
  /** Permission-gated (QUOTE_EDIT_ANY); when true, show Reopen on rejected/expired. */
  canReopen?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const portalUrl = props.portalToken ? `${typeof window !== "undefined" ? window.location.origin : ""}/portal/${props.portalToken}` : null;

  async function sendIt() {
    await new Promise<void>((resolve) => {
      startTransition(async () => {
        const res = await markQuoteAsSentAction(props.quoteId);
        if (res.ok) { toast.success("Quote sent — portal link generated"); router.refresh(); }
        else toast.error("Mark-as-sent failed", { description: res.error });
        resolve();
      });
    });
  }
  async function submitForApproval() {
    await new Promise<void>((resolve) => {
      startTransition(async () => {
        const res = await submitQuoteForApprovalAction(props.quoteId);
        if (res.ok) { toast.success("Submitted for approval"); router.refresh(); }
        else toast.error("Couldn't submit", { description: (res as { error?: string }).error });
        resolve();
      });
    });
  }
  function copyLink() {
    if (portalUrl) { navigator.clipboard.writeText(portalUrl); toast.success("Portal link copied"); }
  }
  async function markAccepted() {
    await new Promise<void>((resolve) => {
      startTransition(async () => {
        const res = await markQuoteAcceptedAction(props.quoteId);
        if ("ok" in res && res.ok) { toast.success("Quote marked accepted"); router.refresh(); }
        else toast.error("Mark-accepted failed", { description: "error" in res ? res.error : undefined });
        resolve();
      });
    });
  }
  async function reopen() {
    await new Promise<void>((resolve) => {
      startTransition(async () => {
        const res = await reopenQuoteAction(props.quoteId);
        if ("ok" in res && res.ok) { toast.success("Quote reopened to draft"); router.refresh(); }
        else toast.error("Reopen failed", { description: "error" in res ? res.error : undefined });
        resolve();
      });
    });
  }
  return (
    <div className="flex items-center gap-2">
      <a href={`/api/quotes/${props.quoteId}/pdf`} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">Quote PDF</a>
      {props.status === "draft" && props.canSendDirectly && (
        <ConfirmDialog
          trigger={
            <Button disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              <Send className="mr-1 h-3.5 w-3.5" />Mark as sent
            </Button>
          }
          title="Mark this quote as sent?"
          description="A public portal token will be generated and the quote will become read-only."
          confirmLabel="Mark as sent"
          disabled={pending}
          onConfirm={sendIt}
        />
      )}
      {props.status === "draft" && !props.canSendDirectly && (
        <Button disabled={pending} onClick={submitForApproval}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          <ShieldCheck className="mr-1 h-3.5 w-3.5" />Submit for approval
        </Button>
      )}
      {props.status === "pending_approval" && (
        <span className="inline-flex items-center gap-1 rounded-full bg-warning/20 px-2.5 py-1 text-xs font-medium text-warning-foreground">
          <ShieldCheck className="h-3 w-3" />Awaiting approval
        </span>
      )}
      {props.status === "approved" && (
        <ConfirmDialog
          trigger={
            <Button disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              <Send className="mr-1 h-3.5 w-3.5" />Send to client
            </Button>
          }
          title="Send this approved quote?"
          description="A public portal token will be generated and the quote will become read-only."
          confirmLabel="Send"
          disabled={pending}
          onConfirm={sendIt}
        />
      )}
      {(props.status === "sent" || props.status === "viewed" || props.status === "accepted") && portalUrl && (
        <Button variant="outline" onClick={copyLink}>Copy portal link</Button>
      )}
      {(props.status === "sent" || props.status === "viewed") && (
        <>
          <ConfirmDialog
            trigger={
              <Button variant="outline" disabled={pending}>
                {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                <Check className="mr-1 h-3.5 w-3.5" />Mark accepted
              </Button>
            }
            title="Mark this quote as accepted?"
            description="Use when the client confirmed acceptance outside the portal (phone, email reply, in-person). Status moves to accepted; convert-to-project unlocks."
            confirmLabel="Mark accepted"
            disabled={pending}
            onConfirm={markAccepted}
          />
          <RejectDialog quoteId={props.quoteId} disabled={pending} onDone={() => router.refresh()} />
        </>
      )}
      {props.status === "accepted" && props.canConvertToProject && (
        <Button asChild>
          <Link href={`/dashboard/projects/new?fromQuote=${props.quoteId}` as never}>
            <ArrowRight className="mr-1 h-3.5 w-3.5" />Convert to project
          </Link>
        </Button>
      )}
      {(props.status === "rejected" || props.status === "expired") && props.canReopen && (
        <ConfirmDialog
          trigger={
            <Button variant="outline" disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              <RefreshCw className="mr-1 h-3.5 w-3.5" />Reopen
            </Button>
          }
          title={`Reopen this ${props.status} quote?`}
          description="The quote returns to draft and the public portal link is invalidated. You can revise lines and re-send."
          confirmLabel="Reopen to draft"
          disabled={pending}
          onConfirm={reopen}
        />
      )}
      {props.status === "accepted" && props.acceptedAt && <span className="text-xs text-success">Accepted {new Date(props.acceptedAt).toLocaleDateString()}</span>}
      {props.expiresAt && props.status === "sent" && <span className="text-xs text-muted-foreground">expires {new Date(props.expiresAt).toLocaleDateString()}</span>}
    </div>
  );
}

function RejectDialog({
  quoteId, disabled, onDone,
}: { quoteId: string; disabled?: boolean; onDone: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [pending, startTransition] = React.useTransition();
  function submit() {
    startTransition(async () => {
      const res = await markQuoteRejectedAction(quoteId, reason);
      if ("ok" in res && res.ok) { toast.success("Quote marked rejected"); setOpen(false); setReason(""); onDone(); }
      else toast.error("Mark-rejected failed", { description: "error" in res ? res.error : undefined });
    });
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={disabled}>
          <X className="mr-1 h-3.5 w-3.5" />Mark rejected
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark quote as rejected</DialogTitle>
          <DialogDescription>
            Use when the client declined outside the portal. Optional reason is
            captured in the activity log.
          </DialogDescription>
        </DialogHeader>
        <div>
          <Label className="text-xs" htmlFor="reject-reason">Reason (optional)</Label>
          <textarea
            id="reject-reason"
            className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
            rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500}
            placeholder="e.g. went with another firm; budget changed; project deferred"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Mark rejected
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
