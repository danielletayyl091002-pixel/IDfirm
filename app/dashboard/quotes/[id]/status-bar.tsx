"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/sonner";
import { markQuoteAsSentAction } from "../actions";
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
      {(props.status === "sent" || props.status === "accepted") && portalUrl && <Button variant="outline" onClick={copyLink}>Copy portal link</Button>}
      {props.status === "accepted" && props.acceptedAt && <span className="text-xs text-success">Accepted {new Date(props.acceptedAt).toLocaleDateString()}</span>}
      {props.expiresAt && props.status === "sent" && <span className="text-xs text-muted-foreground">expires {new Date(props.expiresAt).toLocaleDateString()}</span>}
    </div>
  );
}
