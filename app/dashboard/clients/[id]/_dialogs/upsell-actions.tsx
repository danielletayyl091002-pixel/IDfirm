"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createUpsellAction, updateUpsellStatusAction, convertUpsellToLeadAction,
  markUpsellWonAction, markUpsellLostAction,
} from "@/app/dashboard/clients/actions";
import { toast } from "@/components/ui/sonner";
import type { UpsellStatus } from "@/lib/db/schema";

const STATUSES: UpsellStatus[] = ["identified", "contacted", "qualified", "proposed", "won", "lost", "on_hold"];

export function CreateUpsellButton({ clientId }: { clientId: string }) {
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [valueSgd, setValueSgd] = React.useState("");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">+ New opportunity</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New upsell opportunity</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Description</Label>
            <textarea
              className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">Estimated value (SGD)</Label>
            <Input type="number" value={valueSgd} onChange={(e) => setValueSgd(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={pending || title.trim().length === 0}
            onClick={() => startTransition(async () => {
              const r = await createUpsellAction({
                clientId, source: "manual",
                title, description: description || null,
                estimatedValueCents: valueSgd ? Math.round(parseFloat(valueSgd) * 100) : null,
              });
              if ("ok" in r && r.ok) {
                toast.success("Opportunity created");
                setOpen(false);
              } else {
                toast.error("error" in r ? (r.message ?? r.error) : "Could not create");
              }
            })}
          >Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function UpsellActionsRow({
  oppId, clientId, currentStatus,
}: { oppId: string; clientId: string; currentStatus: UpsellStatus }) {
  const [pending, startTransition] = React.useTransition();
  const [wonOpen, setWonOpen] = React.useState(false);
  const [lostOpen, setLostOpen] = React.useState(false);
  const [revenueSgd, setRevenueSgd] = React.useState("");
  const [reason, setReason] = React.useState("");

  return (
    <div className="flex flex-wrap gap-1.5">
      <select
        className="rounded-md border bg-background px-2 py-1 text-xs"
        value={currentStatus}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as UpsellStatus;
          startTransition(async () => {
            const r = await updateUpsellStatusAction(oppId, clientId, next);
            if ("ok" in r && r.ok) toast.success(`Status → ${next}`);
            else toast.error("error" in r ? (r.message ?? r.error) : "Could not update");
          });
        }}
      >
        {STATUSES.map((s) => (<option key={s} value={s}>{s.replace(/_/g, " ")}</option>))}
      </select>

      <Button size="sm" variant="outline" disabled={pending}
        onClick={() => startTransition(async () => {
          const r = await convertUpsellToLeadAction(oppId, clientId);
          if ("ok" in r && r.ok) toast.success("Converted to lead");
          else toast.error("error" in r ? (r.message ?? r.error) : "Could not convert");
        })}>Convert to lead</Button>

      <Dialog open={wonOpen} onOpenChange={setWonOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="default" disabled={pending}>Won</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader><DialogTitle>Mark opportunity won</DialogTitle></DialogHeader>
          <div>
            <Label className="text-xs">Final revenue (SGD)</Label>
            <Input type="number" value={revenueSgd} onChange={(e) => setRevenueSgd(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWonOpen(false)}>Cancel</Button>
            <Button
              disabled={pending}
              onClick={() => startTransition(async () => {
                const cents = Math.round(parseFloat(revenueSgd || "0") * 100);
                const r = await markUpsellWonAction(oppId, clientId, cents);
                if ("ok" in r && r.ok) { toast.success("Marked won"); setWonOpen(false); }
                else toast.error("error" in r ? (r.message ?? r.error) : "Could not mark won");
              })}
            >Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={lostOpen} onOpenChange={setLostOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline" disabled={pending}>Lost</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark opportunity lost</DialogTitle>
            <DialogDescription>Reason required.</DialogDescription>
          </DialogHeader>
          <div>
            <Label className="text-xs">Reason</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLostOpen(false)}>Cancel</Button>
            <Button
              disabled={pending || reason.trim().length === 0}
              onClick={() => startTransition(async () => {
                const r = await markUpsellLostAction(oppId, clientId, reason);
                if ("ok" in r && r.ok) { toast.success("Marked lost"); setLostOpen(false); }
                else toast.error("error" in r ? (r.message ?? r.error) : "Could not mark lost");
              })}
            >Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
