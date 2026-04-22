"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, PenSquare, Trash2, Clock, CircleDot, CircleCheck, CircleX, CircleSlash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/sonner";
import { PROJECT_PHASES, PHASE_LABELS, type ProjectPhase } from "@/lib/project-execution/phases";
import { completeMilestoneAction, deleteMilestoneAction } from "../actions";
import { MilestoneDialog, SignoffDialog, type Milestone } from "./milestone-dialogs";

export function MilestonesPanel({ projectId, currentPhase, milestones }: { projectId: string; currentPhase: ProjectPhase; milestones: Milestone[] }) {
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<Milestone | null>(null);

  // Group by phase, then sort within each group by sort_order.
  const byPhase = new Map<ProjectPhase, Milestone[]>();
  for (const m of milestones) {
    const arr = byPhase.get(m.phase) ?? [];
    arr.push(m);
    byPhase.set(m.phase, arr);
  }
  const orderedPhases = PROJECT_PHASES.filter((p) => byPhase.has(p));

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
          <Plus className="mr-1 h-4 w-4" />Add milestone
        </Button>
      </div>

      {orderedPhases.length === 0 && (
        <p className="text-sm text-muted-foreground">No milestones yet — use Add milestone to create one.</p>
      )}

      {orderedPhases.map((phase) => (
        <section key={phase} className="space-y-2">
          <h3 className={`text-xs font-semibold uppercase tracking-wider ${phase === currentPhase ? "text-primary" : "text-muted-foreground"}`}>
            {PHASE_LABELS[phase]}
          </h3>
          <ul className="space-y-2">
            {byPhase.get(phase)!.map((m) => (
              <MilestoneRow key={m.id} m={m} onEdit={setEditing} onAnyChange={() => router.refresh()} />
            ))}
          </ul>
        </section>
      ))}

      {(creating || editing) && (
        <MilestoneDialog
          mode={creating ? "create" : "edit"}
          projectId={projectId}
          defaultPhase={currentPhase}
          initial={editing}
          onClose={(changed) => {
            setCreating(false);
            setEditing(null);
            if (changed) router.refresh();
          }}
        />
      )}
    </div>
  );
}

function MilestoneRow({ m, onEdit, onAnyChange }: { m: Milestone; onEdit: (m: Milestone) => void; onAnyChange: () => void }) {
  const [pending, setPending] = React.useState(false);
  const [signoffOpen, setSignoffOpen] = React.useState(false);

  const overdue = m.status !== "completed" && m.status !== "skipped" && m.targetDate
    && new Date(m.targetDate).getTime() < Date.now();

  async function complete() {
    setPending(true);
    try {
      const res = await completeMilestoneAction(m.id, m.projectId);
      if (!res.ok) toast.error("Couldn't complete", { description: res.error });
      else if (res.requiresSignoff) toast.info("Marked in-progress — awaiting client signoff");
      else toast.success("Milestone completed");
      onAnyChange();
    } finally { setPending(false); }
  }

  async function doDelete() {
    const res = await deleteMilestoneAction(m.id, m.projectId);
    if (!res.ok) toast.error("Couldn't delete");
    else { toast.success("Milestone deleted"); onAnyChange(); }
  }

  return (
    <li className="flex items-start justify-between gap-3 rounded-lg border bg-background p-3">
      <div className="flex items-start gap-3">
        <StatusIcon status={m.status} />
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{m.title}</span>
            {m.requiresClientSignoff && (
              <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-medium text-accent-foreground">client signoff</span>
            )}
            {overdue && (
              <span className="rounded-full bg-warning/20 px-2 py-0.5 text-[10px] font-medium text-warning-foreground">overdue</span>
            )}
          </div>
          {m.description && <div className="mt-0.5 text-xs text-muted-foreground">{m.description}</div>}
          <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-muted-foreground tabular-nums">
            {m.targetDate && <span>target {m.targetDate}</span>}
            {m.completedDate && <span>done {m.completedDate}</span>}
            {m.signedOffAt && <span>signed off by {m.signedOffByName ?? "client"}</span>}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1">
        {m.status !== "completed" && (
          <Button size="sm" variant="outline" onClick={complete} disabled={pending}>
            {pending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
            <Check className="mr-1 h-3.5 w-3.5" />
            {m.requiresClientSignoff && !m.signedOffAt ? "Mark done" : "Complete"}
          </Button>
        )}
        {m.requiresClientSignoff && !m.signedOffAt && (
          <Button size="sm" variant="outline" onClick={() => setSignoffOpen(true)}>Record signoff</Button>
        )}
        <Button size="icon" variant="ghost" onClick={() => onEdit(m)} aria-label="Edit milestone">
          <PenSquare className="h-3.5 w-3.5" />
        </Button>
        <ConfirmDialog
          trigger={<Button size="icon" variant="ghost" aria-label="Delete milestone"><Trash2 className="h-3.5 w-3.5" /></Button>}
          title={`Delete "${m.title}"?`}
          description="This cannot be undone. Milestones deleted here are removed from the audit trail of progress but phase transitions are preserved."
          confirmLabel="Delete"
          destructive
          onConfirm={doDelete}
        />
      </div>

      {signoffOpen && <SignoffDialog milestone={m} onClose={(changed) => { setSignoffOpen(false); if (changed) onAnyChange(); }} />}
    </li>
  );
}

function StatusIcon({ status }: { status: Milestone["status"] }) {
  const Icon =
    status === "completed" ? CircleCheck :
    status === "in_progress" ? Clock :
    status === "blocked" ? CircleX :
    status === "skipped" ? CircleSlash :
    CircleDot;
  const cls =
    status === "completed" ? "text-success" :
    status === "in_progress" ? "text-primary" :
    status === "blocked" ? "text-destructive" :
    "text-muted-foreground";
  return <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cls}`} />;
}
