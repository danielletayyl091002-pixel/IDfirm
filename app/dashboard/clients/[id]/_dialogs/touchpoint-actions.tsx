"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  completeTouchpointAction, skipTouchpointAction, createTouchpointAction,
} from "@/app/dashboard/clients/actions";
import { toast } from "@/components/ui/sonner";
import type { TouchpointType } from "@/lib/db/schema";

const TYPES: TouchpointType[] = [
  "check_in", "defect_review", "maintenance_offer", "referral_request",
  "anniversary", "post_handover_survey", "custom",
];

export function CompleteTouchpointButton({ touchpointId, clientId }: { touchpointId: string; clientId: string }) {
  const [open, setOpen] = React.useState(false);
  const [notes, setNotes] = React.useState("");
  const [linkedCommsId, setLinkedCommsId] = React.useState("");
  const [pending, startTransition] = React.useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">Mark complete</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark touchpoint complete</DialogTitle>
          <DialogDescription>Optionally add notes or link to a comms message.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Notes (optional)</Label>
            <textarea
              className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">Linked comms ID (optional)</Label>
            <Input value={linkedCommsId} onChange={(e) => setLinkedCommsId(e.target.value)} placeholder="UUID of comms message" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={pending}
            onClick={() => startTransition(async () => {
              const r = await completeTouchpointAction(touchpointId, clientId, {
                notes: notes || null,
                linkedCommsId: linkedCommsId.trim() || null,
              });
              if ("ok" in r && r.ok) {
                toast.success("Touchpoint marked complete");
                setOpen(false);
              } else {
                toast.error("error" in r ? (r.message ?? r.error) : "Could not complete");
              }
            })}
          >Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SkipTouchpointButton({ touchpointId, clientId }: { touchpointId: string; clientId: string }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [pending, startTransition] = React.useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">Skip</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Skip touchpoint</DialogTitle>
          <DialogDescription>A reason is required for the audit trail.</DialogDescription>
        </DialogHeader>
        <div>
          <Label className="text-xs">Reason</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. client unavailable" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={pending || reason.trim().length === 0}
            onClick={() => startTransition(async () => {
              const r = await skipTouchpointAction(touchpointId, clientId, reason);
              if ("ok" in r && r.ok) {
                toast.success("Touchpoint skipped");
                setOpen(false);
              } else {
                toast.error("error" in r ? (r.message ?? r.error) : "Could not skip");
              }
            })}
          >Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AddCustomTouchpointButton({ clientId }: { clientId: string }) {
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [title, setTitle] = React.useState("");
  const [type, setType] = React.useState<TouchpointType>("custom");
  const [dueAt, setDueAt] = React.useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [notes, setNotes] = React.useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">+ Add custom touchpoint</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a custom touchpoint</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Year-end check-in" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Type</Label>
              <select
                className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
                value={type}
                onChange={(e) => setType(e.target.value as TouchpointType)}
              >
                {TYPES.map((t) => (<option key={t} value={t}>{t}</option>))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Due date</Label>
              <Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            </div>
          </div>
          <div>
            <Label className="text-xs">Notes (optional)</Label>
            <textarea
              className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
              rows={3} value={notes} onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={pending || title.trim().length === 0}
            onClick={() => startTransition(async () => {
              const dueIso = new Date(dueAt + "T00:00:00Z").toISOString();
              const r = await createTouchpointAction({
                clientId, projectId: null, touchpointType: type,
                dueAt: dueIso, title, notes: notes || null,
              });
              if ("ok" in r && r.ok) {
                toast.success("Touchpoint scheduled");
                setOpen(false);
              } else {
                toast.error("error" in r ? (r.message ?? r.error) : "Could not create");
              }
            })}
          >Schedule</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
