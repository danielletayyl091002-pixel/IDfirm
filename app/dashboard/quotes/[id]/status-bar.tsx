"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/sonner";
import { markQuoteAsSentAction } from "../actions";

export function QuoteStatusBar(props: {
  quoteId: string;
  status: "draft" | "sent" | "viewed" | "accepted" | "rejected" | "expired";
  portalToken: string | null;
  sentAt: string | null;
  expiresAt: string | null;
  acceptedAt: string | null;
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
  function copyLink() {
    if (portalUrl) { navigator.clipboard.writeText(portalUrl); toast.success("Portal link copied"); }
  }
  return (
    <div className="flex items-center gap-2">
      <a href={`/api/quotes/${props.quoteId}/pdf`} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">Quote PDF</a>
      {props.status === "draft" && (
        <ConfirmDialog
          trigger={
            <Button disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {pending ? "Sending…" : "Mark as sent"}
            </Button>
          }
          title="Mark this quote as sent?"
          description="A public portal token will be generated and the quote will become read-only. The client can view, comment, and accept via the portal link."
          confirmLabel="Mark as sent"
          disabled={pending}
          onConfirm={sendIt}
        />
      )}
      {(props.status === "sent" || props.status === "accepted") && portalUrl && <Button variant="outline" onClick={copyLink}>Copy portal link</Button>}
      {props.status === "accepted" && props.acceptedAt && <span className="text-xs text-green-900">Accepted {new Date(props.acceptedAt).toLocaleDateString()}</span>}
      {props.expiresAt && props.status === "sent" && <span className="text-xs text-muted-foreground">expires {new Date(props.expiresAt).toLocaleDateString()}</span>}
    </div>
  );
}
