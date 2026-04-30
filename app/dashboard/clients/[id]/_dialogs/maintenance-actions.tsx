"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createMaintenanceContractAction, completeMaintenanceVisitAction,
} from "@/app/dashboard/clients/actions";
import { toast } from "@/components/ui/sonner";
import type { MaintenanceFrequency, MaintenanceServiceType } from "@/lib/db/schema";

const FREQ: MaintenanceFrequency[] = ["annual", "semi_annual", "quarterly", "monthly", "on_demand"];
const SERVICES: MaintenanceServiceType[] = [
  "aircon_servicing", "touchup_painting", "deep_clean", "plumbing_check",
  "electrical_check", "pest_control", "general", "custom",
];

export function CreateContractButton({ clientId }: { clientId: string }) {
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const today = new Date().toISOString().slice(0, 10);
  const oneYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  const [serviceType, setServiceType] = React.useState<MaintenanceServiceType>("general");
  const [frequency, setFrequency] = React.useState<MaintenanceFrequency>("annual");
  const [startDate, setStartDate] = React.useState(today);
  const [endDate, setEndDate] = React.useState(oneYear);
  const [annualSgd, setAnnualSgd] = React.useState("0");
  const [visitSgd, setVisitSgd] = React.useState("0");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">+ New contract</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New maintenance contract</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Service type</Label>
              <select
                className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value as MaintenanceServiceType)}
              >
                {SERVICES.map((s) => (<option key={s} value={s}>{s.replace(/_/g, " ")}</option>))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Frequency</Label>
              <select
                className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as MaintenanceFrequency)}
              >
                {FREQ.map((f) => (<option key={f} value={f}>{f.replace(/_/g, " ")}</option>))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Start date</Label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">End date</Label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Annual value (SGD)</Label>
              <Input type="number" value={annualSgd} onChange={(e) => setAnnualSgd(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Per-visit value (SGD)</Label>
              <Input type="number" value={visitSgd} onChange={(e) => setVisitSgd(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={pending}
            onClick={() => startTransition(async () => {
              const r = await createMaintenanceContractAction({
                clientId,
                serviceType, frequency,
                startDate, endDate,
                annualValueCents: Math.round(parseFloat(annualSgd || "0") * 100),
                visitValueCents: Math.round(parseFloat(visitSgd || "0") * 100),
              });
              if ("ok" in r && r.ok) {
                toast.success(`Contract created · ${"visits" in r ? r.visits : 0} visits scheduled`);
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

export function CompleteVisitButton({ visitId, clientId }: { visitId: string; clientId: string }) {
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [notes, setNotes] = React.useState("");
  const [generatesInvoice, setGeneratesInvoice] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">Mark visited</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Complete maintenance visit</DialogTitle>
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
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={generatesInvoice} onChange={(e) => setGeneratesInvoice(e.target.checked)} />
            Generate progress invoice for this visit
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={pending}
            onClick={() => startTransition(async () => {
              const r = await completeMaintenanceVisitAction(visitId, clientId, {
                notes: notes || null, generatesInvoice,
              });
              if ("ok" in r && r.ok) {
                toast.success("Visit completed");
                setOpen(false);
              } else {
                toast.error("error" in r ? (r.message ?? r.error) : "Could not complete");
              }
            })}
          >Complete</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
