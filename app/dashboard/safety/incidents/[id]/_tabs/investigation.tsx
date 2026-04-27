"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { closeIncidentAction, updateIncidentStatusAction } from "../../../actions";
import type { IncidentRow } from "@/lib/db/queries/workplace-incidents";

export function InvestigationTab({
  incident, canInvestigate,
}: { incident: IncidentRow; canInvestigate: boolean }) {
  const router = useRouter();
  const [rca, setRca] = React.useState(incident.rootCauseAnalysis ?? "");
  const [actions, setActions] = React.useState(incident.correctiveActions ?? "");
  const [pending, setPending] = React.useState<"investigate" | "close" | null>(null);
  const closed = incident.status === "closed";
  const editing = incident.status === "under_investigation";

  async function moveToInvestigating() {
    setPending("investigate");
    try {
      const r = await updateIncidentStatusAction(incident.id, "under_investigation");
      if (r && "ok" in r && r.ok) { toast.success("Marked under investigation"); router.refresh(); }
      else toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
    } finally { setPending(null); }
  }

  async function close() {
    if (rca.trim().length < 3) { toast.error("RCA is required."); return; }
    if (actions.trim().length < 3) { toast.error("Corrective actions are required."); return; }
    setPending("close");
    try {
      const r = await closeIncidentAction(incident.id, rca, actions);
      if (r && "ok" in r && r.ok) { toast.success("Incident closed"); router.refresh(); }
      else toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
    } finally { setPending(null); }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ContentCard>
        <ContentCardHeader title="Description" subtitle="Read-only after report." />
        <ContentCardBody>
          <p className="whitespace-pre-wrap text-sm">{incident.description}</p>
          {incident.immediateActionTaken && (
            <div className="mt-3 rounded-md border bg-muted/40 p-3 text-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Immediate action</div>
              <p className="mt-1 whitespace-pre-wrap">{incident.immediateActionTaken}</p>
            </div>
          )}
        </ContentCardBody>
      </ContentCard>

      <ContentCard>
        <ContentCardHeader
          title="Root cause &amp; corrective actions"
          subtitle={editing ? "Editable while under investigation."
            : closed ? "Closed — read-only." : "Move to investigation to edit."}
        />
        <ContentCardBody>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Root cause analysis</label>
            <textarea
              value={rca} onChange={(e) => setRca(e.target.value)} rows={4} maxLength={5000}
              disabled={!canInvestigate || closed || !editing}
              className="mt-1 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
            />
          </div>
          <div className="mt-3">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Corrective actions (required to close)</label>
            <textarea
              value={actions} onChange={(e) => setActions(e.target.value)} rows={4} maxLength={5000}
              disabled={!canInvestigate || closed || !editing}
              className="mt-1 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
            />
          </div>
          {canInvestigate && !closed && (
            <div className="mt-3 flex flex-wrap gap-2">
              {!editing && (
                <Button size="sm" variant="outline" onClick={moveToInvestigating} disabled={pending !== null}>
                  {pending === "investigate" && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
                  Mark under investigation
                </Button>
              )}
              {editing && (
                <Button size="sm" variant="destructive" onClick={close} disabled={pending !== null}>
                  {pending === "close" ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : <Lock className="mr-2 h-3 w-3" />}
                  Close incident
                </Button>
              )}
            </div>
          )}
          {!canInvestigate && (
            <p className="mt-2 text-xs text-muted-foreground">Your role cannot edit RCA / corrective actions.</p>
          )}
        </ContentCardBody>
      </ContentCard>
    </div>
  );
}
