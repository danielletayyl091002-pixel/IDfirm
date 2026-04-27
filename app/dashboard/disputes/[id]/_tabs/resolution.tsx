"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { closeDisputeAction } from "../../actions";
import type { DisputeRow } from "@/lib/db/queries/disputes";

export function ResolutionTab({
  dispute, canClose,
}: { dispute: DisputeRow; canClose: boolean }) {
  const router = useRouter();
  const [summary, setSummary] = React.useState(dispute.resolutionSummary ?? "");
  const [pending, setPending] = React.useState(false);
  const closed = dispute.status === "closed";

  async function close() {
    if (summary.trim().length < 5) { toast.error("Summary must be at least 5 characters."); return; }
    setPending(true);
    try {
      const r = await closeDisputeAction(dispute.id, summary);
      if (r && "ok" in r && r.ok) { toast.success("Dispute closed"); router.refresh(); }
      else toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
    } finally { setPending(false); }
  }

  return (
    <ContentCard>
      <ContentCardHeader
        title="Resolution"
        subtitle={closed
          ? `Closed ${dispute.closedAt ? new Date(dispute.closedAt).toLocaleString() : ""}`
          : "Capture how the dispute was resolved before closing."}
      />
      <ContentCardBody>
        <textarea
          value={summary} onChange={(e) => setSummary(e.target.value)}
          rows={6} maxLength={5000}
          disabled={!canClose || closed}
          placeholder="Summarise the resolution outcome — financial settlement, scope agreement, etc."
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
        />
        {!canClose && !closed && (
          <p className="mt-2 text-xs text-muted-foreground">Your role cannot close disputes.</p>
        )}
        {canClose && !closed && (
          <div className="mt-3">
            <Button size="sm" variant="destructive" onClick={close} disabled={pending}>
              {pending ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : <Lock className="mr-2 h-3 w-3" />}
              Close dispute
            </Button>
          </div>
        )}
        {closed && (
          <p className="mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="h-3 w-3" /> This dispute is closed and read-only.
          </p>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
