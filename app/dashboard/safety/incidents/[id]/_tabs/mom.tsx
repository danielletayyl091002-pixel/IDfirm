"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { markMOMSubmittedAction } from "../../../actions";
import type { IncidentRow } from "@/lib/db/queries/workplace-incidents";

export function MOMTab({
  incident, canSubmit,
}: { incident: IncidentRow; canSubmit: boolean }) {
  const router = useRouter();
  const [reference, setReference] = React.useState(incident.momForm1aReference ?? "");
  const [pending, setPending] = React.useState(false);
  const submitted = !!incident.momForm1aSubmittedAt;
  const overdueDays = (() => {
    if (submitted) return 0;
    return Math.max(0, Math.floor((Date.now() - new Date(incident.occurredAt).getTime()) / 86_400_000));
  })();

  async function mark() {
    if (!reference.trim()) { toast.error("MOM reference required."); return; }
    setPending(true);
    try {
      const r = await markMOMSubmittedAction(incident.id, reference.trim());
      if (r && "ok" in r && r.ok) { toast.success("Marked submitted"); router.refresh(); }
      else toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
    } finally { setPending(false); }
  }

  return (
    <ContentCard>
      <ContentCardHeader
        title="MOM Form 1A submission"
        subtitle={submitted
          ? `Submitted ${new Date(incident.momForm1aSubmittedAt!).toLocaleString()}`
          : `Pending — ${overdueDays}d since occurrence (deadline 7d).`}
      />
      <ContentCardBody>
        {submitted ? (
          <div className="space-y-2 text-sm">
            <div className="inline-flex items-center gap-2 text-success">
              <CheckCircle2 className="h-4 w-4" />
              <span className="font-medium">Form 1A submitted to MOM</span>
            </div>
            <dl className="grid gap-1 text-xs">
              <Row k="Reference" v={incident.momForm1aReference ?? "—"} />
              <Row k="Submitted at" v={new Date(incident.momForm1aSubmittedAt!).toLocaleString()} />
            </dl>
          </div>
        ) : (
          <div className="space-y-3">
            {overdueDays > 7 && (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
                Overdue by {overdueDays - 7} days. MOM Form 1A must be submitted within 7 days of the incident.
              </div>
            )}
            <div>
              <Label>MOM reference number</Label>
              <Input
                value={reference} onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. MOM-1A-2026-0001" disabled={!canSubmit}
              />
            </div>
            {canSubmit ? (
              <Button size="sm" onClick={mark} disabled={pending || !reference.trim()}>
                {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
                Mark submitted
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">Your role cannot mark MOM submissions.</p>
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
