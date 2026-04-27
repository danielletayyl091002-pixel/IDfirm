"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { raiseDisputeAction } from "../actions";
import type { DisputeCategory } from "@/lib/db/schema";

const CATEGORIES: { v: DisputeCategory; label: string }[] = [
  { v: "workmanship_quality", label: "Workmanship" },
  { v: "delay", label: "Delay" },
  { v: "payment", label: "Payment" },
  { v: "scope_change", label: "Scope change" },
  { v: "material_substitution", label: "Material substitution" },
  { v: "safety", label: "Safety" },
  { v: "other", label: "Other" },
];

export function RaiseDisputeButton({
  defaultProjectId, defaultClientId,
}: { defaultProjectId?: string; defaultClientId?: string } = {}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [projectId, setProjectId] = React.useState(defaultProjectId ?? "");
  const [clientId, setClientId] = React.useState(defaultClientId ?? "");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<DisputeCategory>("workmanship_quality");
  const [amount, setAmount] = React.useState<string>("");

  async function submit() {
    if (!projectId || !clientId || !title.trim() || !description.trim()) {
      toast.error("Project, client, title and description are required.");
      return;
    }
    setPending(true);
    try {
      const cents = amount.trim() ? Math.round(Number(amount) * 100) : null;
      const r = await raiseDisputeAction({
        projectId, clientId, category, title, description,
        amountInDisputeCents: cents,
      });
      if (r && "ok" in r && r.ok) {
        toast.success("Dispute raised");
        setOpen(false);
        router.push(`/dashboard/disputes/${r.id}`);
      } else {
        const err = r && "error" in r ? r.error : "Failed";
        toast.error("Failed to raise", { description: String(err) });
      }
    } finally { setPending(false); }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm"><Plus className="mr-1 h-3 w-3" /> Raise dispute</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Raise dispute</DialogTitle>
          <DialogDescription>Records a CaseTrust dispute. Project and client are required.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!defaultProjectId && (
            <>
              <div>
                <Label>Project ID</Label>
                <Input value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="UUID of the project" />
              </div>
              <div>
                <Label>Client ID</Label>
                <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="UUID of the client" />
              </div>
            </>
          )}
          <div>
            <Label>Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
          </div>
          <div>
            <Label>Description</Label>
            <textarea
              value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={5000}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Category</Label>
              <select
                value={category} onChange={(e) => setCategory(e.target.value as DisputeCategory)}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <Label>Amount (SGD, optional)</Label>
              <Input
                type="number" min="0" step="0.01" value={amount}
                onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 1500.00"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button size="sm" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button size="sm" onClick={submit} disabled={pending}>
              {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Raise
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
