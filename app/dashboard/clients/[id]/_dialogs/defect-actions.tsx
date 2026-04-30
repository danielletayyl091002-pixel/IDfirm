"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  closeDefectAction, closeDLPAction, updateDefectStatusAction,
} from "@/app/dashboard/clients/actions";
import { toast } from "@/components/ui/sonner";
import type { DefectStatus } from "@/lib/db/schema";

const STATUS_OPTIONS: DefectStatus[] = [
  "reported", "under_review", "fix_scheduled", "fixed", "disputed",
];

export function CloseDefectButton({ defectId, projectId, disabled }: { defectId: string; projectId: string; disabled?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [summary, setSummary] = React.useState("");
  const [pending, startTransition] = React.useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default" disabled={disabled}>Close defect</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close defect</DialogTitle>
          <DialogDescription>A fix summary (≥ 5 chars) is required.</DialogDescription>
        </DialogHeader>
        <div>
          <Label className="text-xs">Fix summary</Label>
          <textarea
            className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
            rows={4}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={pending || summary.trim().length < 5}
            onClick={() => startTransition(async () => {
              const r = await closeDefectAction(defectId, projectId, summary);
              if ("ok" in r && r.ok) {
                toast.success("Defect closed");
                setOpen(false);
              } else {
                toast.error("error" in r ? (r.message ?? r.error) : "Could not close");
              }
            })}
          >Close defect</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function UpdateDefectStatusButton({
  defectId, projectId, currentStatus,
}: { defectId: string; projectId: string; currentStatus: DefectStatus }) {
  const [open, setOpen] = React.useState(false);
  const [target, setTarget] = React.useState<DefectStatus>(currentStatus);
  const [pending, startTransition] = React.useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">Update status</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update defect status</DialogTitle>
        </DialogHeader>
        <div>
          <Label className="text-xs">New status</Label>
          <select
            className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
            value={target}
            onChange={(e) => setTarget(e.target.value as DefectStatus)}
          >
            {STATUS_OPTIONS.map((s) => (<option key={s} value={s}>{s.replace(/_/g, " ")}</option>))}
          </select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={pending}
            onClick={() => startTransition(async () => {
              const r = await updateDefectStatusAction(defectId, projectId, target);
              if ("ok" in r && r.ok) {
                toast.success(`Defect → ${target}`);
                setOpen(false);
              } else {
                toast.error("error" in r ? (r.message ?? r.error) : "Could not update");
              }
            })}
          >Update</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CloseDLPButton({ dlpId, projectId }: { dlpId: string; projectId: string }) {
  const [open, setOpen] = React.useState(false);
  const [summary, setSummary] = React.useState("");
  const [pending, startTransition] = React.useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">Close DLP</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close DLP</DialogTitle>
          <DialogDescription>Closure summary (≥ 5 chars) is required.</DialogDescription>
        </DialogHeader>
        <div>
          <Label className="text-xs">Closure summary</Label>
          <Input value={summary} onChange={(e) => setSummary(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={pending || summary.trim().length < 5}
            onClick={() => startTransition(async () => {
              const r = await closeDLPAction(dlpId, projectId, summary);
              if ("ok" in r && r.ok) {
                toast.success("DLP closed");
                setOpen(false);
              } else {
                toast.error("error" in r ? (r.message ?? r.error) : "Could not close DLP");
              }
            })}
          >Close DLP</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
