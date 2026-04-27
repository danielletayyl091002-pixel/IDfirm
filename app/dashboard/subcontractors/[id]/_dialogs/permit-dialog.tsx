"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { updateWorkPermitAction } from "../../actions";
import type { WorkerRow } from "@/lib/db/queries/subcontractor-workers";
import type { WorkPermitType, WorkPermitStatus } from "@/lib/db/schema";

const TYPES: { v: WorkPermitType; label: string }[] = [
  { v: "citizen", label: "Citizen" },
  { v: "pr", label: "Permanent resident" },
  { v: "s_pass", label: "S Pass" },
  { v: "work_permit", label: "Work Permit" },
  { v: "employment_pass", label: "Employment Pass" },
  { v: "not_applicable", label: "Not applicable" },
  { v: "other", label: "Other" },
];

export function permitStatusPillClass(s: WorkPermitStatus): string {
  if (s === "expired") return "bg-destructive/15 text-destructive";
  if (s === "expiring_soon") return "bg-amber-500/15 text-amber-700 dark:text-amber-400";
  if (s === "valid") return "bg-success/15 text-success";
  if (s === "pending_renewal") return "bg-blue-500/15 text-blue-600 dark:text-blue-400";
  if (s === "cancelled") return "bg-muted text-muted-foreground";
  return "bg-muted text-muted-foreground";
}

export function PermitDialog({
  worker, subId, onClose,
}: { worker: WorkerRow; subId: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [type, setType] = React.useState<WorkPermitType>(worker.workPermitType);
  const [number, setNumber] = React.useState(worker.workPermitNumber ?? "");
  const [expiry, setExpiry] = React.useState(worker.workPermitExpiryDate ?? "");
  const [nationality, setNationality] = React.useState(worker.nationality ?? "");
  const [finMasked, setFinMasked] = React.useState("");

  async function save() {
    setPending(true);
    try {
      const r = await updateWorkPermitAction(worker.id, subId, {
        workPermitType: type,
        workPermitNumber: number.trim() || null,
        workPermitExpiryDate: expiry.trim() || null,
        nationality: nationality.trim() || null,
        nricOrFinMasked: finMasked.trim() || undefined,
      });
      if (r && "ok" in r && r.ok) {
        toast.success(`Permit updated (status: ${r.computedStatus.replace(/_/g, " ")})`);
        onClose();
        router.refresh();
      } else {
        toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
      }
    } finally { setPending(false); }
  }

  return (
    <Dialog open={true} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit work permit · {worker.name}</DialogTitle>
          <DialogDescription>Status is recomputed from expiry on save.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Permit type</Label>
            <select
              value={type} onChange={(e) => setType(e.target.value as WorkPermitType)}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
            >
              {TYPES.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Permit number</Label>
              <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="e.g. F1234567Z" />
            </div>
            <div>
              <Label>Expiry date</Label>
              <Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
            </div>
            <div>
              <Label>Nationality</Label>
              <Input value={nationality} onChange={(e) => setNationality(e.target.value)} placeholder="e.g. SG, MY" />
            </div>
            <div>
              <Label>FIN/NRIC (masked, optional)</Label>
              <Input value={finMasked} onChange={(e) => setFinMasked(e.target.value)} placeholder="••••567Z" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button size="sm" variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button size="sm" onClick={save} disabled={pending}>
              {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
