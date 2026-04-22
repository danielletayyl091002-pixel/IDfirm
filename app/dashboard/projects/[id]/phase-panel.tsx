"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { PROJECT_PHASES, PHASE_LABELS, canTransitionTo, type ProjectPhase } from "@/lib/project-execution/phases";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { transitionPhaseAction } from "../actions";

export function PhaseTransitionPanel({ projectId, currentPhase }: { projectId: string; currentPhase: ProjectPhase }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [toPhase, setToPhase] = React.useState<ProjectPhase>(() => {
    // Default selection: next valid phase.
    const candidates = PROJECT_PHASES.filter((p) => canTransitionTo(currentPhase, p).ok);
    return (candidates[0] ?? currentPhase) as ProjectPhase;
  });
  const [notes, setNotes] = React.useState("");
  const [pending, setPending] = React.useState(false);

  const validTargets = PROJECT_PHASES.filter((p) => canTransitionTo(currentPhase, p).ok);

  async function confirm(e: React.MouseEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      const res = await transitionPhaseAction(projectId, toPhase, notes.trim() || null);
      if (res.ok) {
        toast.success(`Moved to ${PHASE_LABELS[toPhase]}`);
        setOpen(false);
        setNotes("");
        router.refresh();
      } else {
        toast.error("Transition rejected", { description: res.error });
      }
    } finally {
      setPending(false);
    }
  }

  if (validTargets.length === 0) {
    return <p className="text-sm text-muted-foreground">This project is closed. No further transitions.</p>;
  }

  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!pending) setOpen(o); }}>
      <AlertDialogTrigger asChild>
        <Button className="w-full">
          <ArrowRight className="mr-2 h-4 w-4" />
          Move to next phase
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Transition phase</AlertDialogTitle>
          <AlertDialogDescription>
            Currently: <b>{PHASE_LABELS[currentPhase]}</b>. Pick the new phase and optionally add a note — both are recorded in the audit trail.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Move to</Label>
            <Select value={toPhase} onValueChange={(v) => setToPhase(v as ProjectPhase)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {validTargets.map((p) => (
                  <SelectItem key={p} value={p}>{PHASE_LABELS[p]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Notes (optional)</Label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={1000}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="e.g. Client approved material selections, starting carpentry next Monday"
            />
          </div>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={confirm} disabled={pending} className={cn(buttonVariants())}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Confirm transition
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
