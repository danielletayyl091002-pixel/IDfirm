"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import {
  proposeAssignmentAction, approveAssignmentAction, completeAssignmentAction,
  cancelAssignmentAction,
} from "@/app/dashboard/subcontractors/actions";
import type { AssignmentRow } from "@/lib/db/queries/subcontractor-assignments";
import type { SubcontractorRow } from "@/lib/db/queries/subcontractors";
import type { Trade } from "@/lib/db/schema";

type Props = {
  projectId: string;
  projectStartDate: string | null;
  projectEndDate: string | null;
  assignments: AssignmentRow[];
  candidatesByTrade: Record<string, SubcontractorRow[]>;
  conflicts: Record<string, string[]>; // assignmentId → array of conflict descriptions
  canAssign: boolean;
  canApprove: boolean;
};

const TRADES: Trade[] = [
  "carpentry","tiling","painting","electrical","plumbing",
  "ceiling_partition","glasswork","aircon_mep","general","specialist",
];

export function SubcontractorsPanel({
  projectId, projectStartDate, projectEndDate, assignments, candidatesByTrade, conflicts,
  canAssign, canApprove,
}: Props) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [picker, setPicker] = React.useState<Trade | null>(null);

  async function propose(subId: string, trade: Trade) {
    setPending(true);
    try {
      const r = await proposeAssignmentAction({
        subcontractorId: subId, projectId, trade,
        startDate: projectStartDate ?? undefined, endDate: projectEndDate ?? undefined,
      });
      if (r.ok) { toast.success("Proposed"); setPicker(null); router.refresh(); }
      else toast.error("Failed", { description: "message" in r ? r.message : r.error });
    } finally { setPending(false); }
  }

  async function approve(a: AssignmentRow) {
    setPending(true);
    try {
      const r = await approveAssignmentAction(a.id, a.subcontractorId, projectId);
      if (r.ok) { toast.success("Approved"); router.refresh(); }
      else toast.error("Failed", { description: "message" in r ? r.message : r.error });
    } finally { setPending(false); }
  }

  async function complete(a: AssignmentRow) {
    setPending(true);
    try {
      const r = await completeAssignmentAction(a.id, a.subcontractorId, projectId);
      if (r.ok) { toast.success("Completed"); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  async function cancel(a: AssignmentRow) {
    const reason = window.prompt("Cancellation reason:");
    if (!reason) return;
    setPending(true);
    try {
      const r = await cancelAssignmentAction(a.id, a.subcontractorId, projectId, reason);
      if (r.ok) { toast.success("Cancelled"); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  return (
    <div className="space-y-3">
      {assignments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No subcontractors assigned to this project yet.</p>
      ) : (
        <ul className="space-y-2">
          {assignments.map((a) => {
            const conf = conflicts[a.id] ?? [];
            return (
              <li key={a.id} className="rounded-md border bg-background p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/dashboard/subcontractors/${a.subcontractorId}`} className="font-medium hover:underline">
                      {a.subcontractorName ?? "Subcontractor"}
                    </Link>
                    <span className="ml-2 text-xs text-muted-foreground">{a.trade}</span>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {a.startDate ?? "—"} → {a.endDate ?? "—"} · <span className="capitalize">{a.status}</span>
                    </div>
                    {conf.length > 0 && (
                      <div className="mt-2 inline-flex items-start gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                        <div>
                          <strong>Schedule conflict:</strong>
                          <ul className="mt-0.5">
                            {conf.map((c, i) => <li key={i}>· {c}</li>)}
                          </ul>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {a.status === "proposed" && canApprove && (
                      <Button size="sm" onClick={() => approve(a)} disabled={pending}>Approve</Button>
                    )}
                    {a.status === "engaged" && canAssign && (
                      <Button size="sm" variant="outline" onClick={() => complete(a)} disabled={pending}>Complete</Button>
                    )}
                    {(a.status === "proposed" || a.status === "engaged") && canAssign && (
                      <Button size="sm" variant="ghost" onClick={() => cancel(a)} disabled={pending}>Cancel</Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canAssign && (
        <div className="rounded-md border border-dashed p-3">
          <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Assign by trade
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TRADES.map((t) => (
              <Button
                key={t} size="sm" variant={picker === t ? "default" : "outline"}
                onClick={() => setPicker(picker === t ? null : t)}
                disabled={pending}
              >
                {t.replace(/_/g, " ")}
              </Button>
            ))}
          </div>
          {picker && (
            <div className="mt-3 border-t pt-3">
              <div className="mb-2 text-xs text-muted-foreground">
                {(candidatesByTrade[picker] ?? []).length} candidate{(candidatesByTrade[picker] ?? []).length === 1 ? "" : "s"} for {picker.replace(/_/g," ")} (preferred first)
              </div>
              {(candidatesByTrade[picker] ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No active subs for this trade.</p>
              ) : (
                <ul className="space-y-1">
                  {(candidatesByTrade[picker] ?? []).map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                      <span>
                        {c.preferred && <span className="mr-1 text-amber-500">★</span>}
                        {c.name}
                      </span>
                      <Button size="sm" variant="ghost" onClick={() => propose(c.id, picker)} disabled={pending}>
                        {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
                        <Plus className="mr-1 h-3 w-3" /> Propose
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
