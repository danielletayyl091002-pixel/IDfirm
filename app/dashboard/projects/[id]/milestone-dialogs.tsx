"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { PROJECT_PHASES, PHASE_LABELS, type ProjectPhase } from "@/lib/project-execution/phases";
import { upsertMilestoneAction, recordMilestoneSignoffAction } from "../actions";

export type Milestone = {
  id: string;
  projectId: string;
  phase: ProjectPhase;
  milestoneType: "phase_start" | "phase_complete" | "client_signoff" | "permit_filed" | "permit_approved" | "delivery" | "inspection" | "payment_due" | "custom";
  title: string;
  description: string | null;
  targetDate: string | null;
  completedDate: string | null;
  status: "pending" | "in_progress" | "completed" | "blocked" | "skipped";
  requiresClientSignoff: boolean;
  signedOffAt: string | null;
  signedOffByName: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

const MILESTONE_TYPES = [
  "custom", "phase_start", "phase_complete", "client_signoff",
  "permit_filed", "permit_approved", "delivery", "inspection", "payment_due",
] as const;

export function MilestoneDialog({ mode, projectId, defaultPhase, initial, onClose }: {
  mode: "create" | "edit";
  projectId: string;
  defaultPhase: ProjectPhase;
  initial: Milestone | null;
  onClose: (changed: boolean) => void;
}) {
  const [title, setTitle] = React.useState(initial?.title ?? "");
  const [description, setDescription] = React.useState(initial?.description ?? "");
  const [phase, setPhase] = React.useState<ProjectPhase>(initial?.phase ?? defaultPhase);
  const [milestoneType, setMilestoneType] = React.useState(initial?.milestoneType ?? "custom");
  const [targetDate, setTargetDate] = React.useState(initial?.targetDate ?? "");
  const [requiresClientSignoff, setRequiresClientSignoff] = React.useState(initial?.requiresClientSignoff ?? false);
  const [pending, setPending] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setPending(true);
    try {
      const res = await upsertMilestoneAction({
        id: initial?.id,
        projectId,
        phase,
        title: title.trim(),
        description: description.trim() || null,
        milestoneType,
        targetDate: targetDate || null,
        requiresClientSignoff,
        sortOrder: initial?.sortOrder ?? 50,
      });
      if (res.ok) { toast.success(mode === "create" ? "Milestone created" : "Milestone updated"); onClose(true); }
      else toast.error("Save failed");
    } finally { setPending(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(false); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Add milestone" : "Edit milestone"}</DialogTitle>
          <DialogDescription>Milestones are the concrete deliverables within each phase.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <Label>Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required />
          </div>
          <div>
            <Label>Description</Label>
            <textarea value={description ?? ""} onChange={(e) => setDescription(e.target.value)} rows={2}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label>Phase</Label>
              <Select value={phase} onValueChange={(v) => setPhase(v as ProjectPhase)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PROJECT_PHASES.map((p) => <SelectItem key={p} value={p}>{PHASE_LABELS[p]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Type</Label>
              <Select value={milestoneType} onValueChange={(v) => setMilestoneType(v as typeof milestoneType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MILESTONE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{t.replace(/_/g, " ")}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Target date</Label>
            <Input type="date" value={targetDate ?? ""} onChange={(e) => setTargetDate(e.target.value)} />
          </div>
          <div className="flex items-center gap-3">
            <Switch checked={requiresClientSignoff} onCheckedChange={setRequiresClientSignoff} />
            <Label>Requires client signoff</Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onClose(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending || !title.trim()}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mode === "create" ? "Create" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SignoffDialog({ milestone, onClose }: { milestone: Milestone; onClose: (changed: boolean) => void }) {
  const [name, setName] = React.useState("");
  const [pending, setPending] = React.useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setPending(true);
    try {
      const res = await recordMilestoneSignoffAction(milestone.id, milestone.projectId, name.trim());
      if (res.ok) { toast.success("Signoff recorded"); onClose(true); }
      else toast.error("Couldn't record signoff", { description: res.error });
    } finally { setPending(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(false); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record client signoff</DialogTitle>
          <DialogDescription>
            For now, capture the client name manually — the portal-based signoff flow ships in a later Phase 3 slice.
            The milestone will be marked <b>completed</b> with the signoff timestamp.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <Label>Client name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tan Wei Ming" autoFocus required />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onClose(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Record signoff
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
