"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { centsToSgd } from "@/lib/utils";
import { createPaymentRunAction } from "../actions";

export function NewPaymentRunForm({ approved }: { approved: { id: string; number: string; vendor: string; totalCents: number }[] }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [date, setDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [selected, setSelected] = React.useState<string[]>([]);
  const total = approved.filter((r) => selected.includes(r.id)).reduce((s, r) => s + r.totalCents, 0);

  function submit() {
    if (selected.length === 0) { toast.error("Pick at least one invoice"); return; }
    start(async () => {
      const res = await createPaymentRunAction({ scheduledFor: date, supplierInvoiceIds: selected });
      if (res.ok) { toast.success("Run created"); router.push(`/dashboard/procurement/payment-runs/${res.id}`); }
    });
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">New payment run</h1>
      <div><Label>Scheduled date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <div className="rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40"><tr><th className="w-10 p-2" /><th className="p-2 text-left">Invoice</th><th className="p-2 text-left">Vendor</th><th className="p-2 text-right">Total</th></tr></thead>
          <tbody>
            {approved.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-sm text-muted-foreground">No approved invoices.</td></tr>}
            {approved.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-2"><input type="checkbox" checked={selected.includes(r.id)} onChange={() => setSelected((cur) => cur.includes(r.id) ? cur.filter((x) => x !== r.id) : [...cur, r.id])} /></td>
                <td className="p-2">{r.number}</td>
                <td className="p-2">{r.vendor}</td>
                <td className="p-2 text-right font-mono">{centsToSgd(r.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-right font-semibold">Total: <span className="font-mono">SGD {centsToSgd(total)}</span></div>
      <Button onClick={submit} disabled={pending || selected.length === 0}>Create run</Button>
    </div>
  );
}
