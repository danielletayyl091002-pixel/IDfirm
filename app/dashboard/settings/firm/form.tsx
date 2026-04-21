"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/sonner";
import { updateFirmProfileAction } from "../actions";

type Form = {
  name: string; uen: string; gstRegistered: boolean;
  casetrustRegistered: boolean; casetrustNumber: string;
  invoiceNumberPrefix: string; defaultDepositPctBps: number;
};

export function FirmProfileForm({ initial }: { initial: Form }) {
  const router = useRouter();
  const [v, setV] = React.useState<Form>(initial);
  const [pending, start] = React.useTransition();

  function save() {
    start(async () => {
      const res = await updateFirmProfileAction({
        name: v.name, uen: v.uen || null, gstRegistered: v.gstRegistered,
        casetrustRegistered: v.casetrustRegistered,
        casetrustNumber: v.casetrustNumber || null,
        invoiceNumberPrefix: v.invoiceNumberPrefix,
        defaultDepositPctBps: v.defaultDepositPctBps,
      });
      if (res.ok) { toast.success("Saved"); router.refresh(); }
      else toast.error("Save failed");
    });
  }

  return (
    <div className="max-w-xl space-y-4 rounded-lg border bg-card p-5">
      <div><Label>Firm name</Label><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
      <div><Label>UEN</Label><Input value={v.uen} onChange={(e) => setV({ ...v, uen: e.target.value })} /></div>
      <div className="flex items-center gap-3"><Switch checked={v.gstRegistered} onCheckedChange={(b) => setV({ ...v, gstRegistered: b })} /><Label>GST registered</Label></div>
      <div className="flex items-center gap-3"><Switch checked={v.casetrustRegistered} onCheckedChange={(b) => setV({ ...v, casetrustRegistered: b })} /><Label>CaseTrust registered</Label></div>
      <div><Label>CaseTrust number</Label><Input value={v.casetrustNumber} onChange={(e) => setV({ ...v, casetrustNumber: e.target.value })} /></div>
      <div><Label>Invoice-number prefix</Label><Input value={v.invoiceNumberPrefix} onChange={(e) => setV({ ...v, invoiceNumberPrefix: e.target.value.toUpperCase() })} /></div>
      <div><Label>Default deposit % (bps — 2000 = 20%)</Label><Input type="number" min={0} max={10000} value={v.defaultDepositPctBps} onChange={(e) => setV({ ...v, defaultDepositPctBps: Number(e.target.value) })} /></div>
      <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
    </div>
  );
}
