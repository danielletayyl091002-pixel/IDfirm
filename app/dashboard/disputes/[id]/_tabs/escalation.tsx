"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { escalateDisputeAction } from "../../actions";
import type { DisputeRow } from "@/lib/db/queries/disputes";

export function EscalationTab({
  dispute, canEscalate,
}: { dispute: DisputeRow; canEscalate: boolean }) {
  const router = useRouter();
  const [reference, setReference] = React.useState(dispute.escalationReference ?? "");
  const [pending, setPending] = React.useState(false);
  const escalated = !!dispute.escalatedAt;

  async function escalate() {
    setPending(true);
    try {
      const r = await escalateDisputeAction(dispute.id, reference.trim() || null);
      if (r && "ok" in r && r.ok) { toast.success("Escalated to CaseTrust"); router.refresh(); }
      else toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
    } finally { setPending(false); }
  }

  return (
    <ContentCard>
      <ContentCardHeader
        title="CaseTrust escalation"
        subtitle={escalated
          ? `Escalated ${new Date(dispute.escalatedAt!).toLocaleString()}`
          : "Send the dispute to CaseTrust for binding mediation."}
      />
      <ContentCardBody>
        {escalated ? (
          <div className="space-y-3 text-sm">
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
              <div className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" />
                <span className="font-medium">Escalated to CaseTrust</span>
              </div>
              <dl className="mt-2 grid gap-1 text-xs">
                <Row k="CaseTrust reference" v={dispute.escalationReference ?? "—"} />
                <Row k="Escalated at" v={new Date(dispute.escalatedAt!).toLocaleString()} />
              </dl>
            </div>
            <p className="text-xs text-muted-foreground">
              Attach supporting documents via the project documents tab. CaseTrust uses
              the same document IDs referenced from the project.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <Label>CaseTrust reference number (optional)</Label>
              <Input
                value={reference} onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. CT-2026-0123"
                disabled={!canEscalate}
              />
            </div>
            {!canEscalate ? (
              <p className="text-xs text-muted-foreground">Only firm owners can escalate.</p>
            ) : (
              <Button size="sm" variant="destructive" onClick={escalate} disabled={pending}>
                {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
                Escalate to CaseTrust
              </Button>
            )}
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="font-mono">{v}</dd>
    </div>
  );
}
