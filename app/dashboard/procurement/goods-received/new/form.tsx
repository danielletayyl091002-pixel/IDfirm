"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { createGrnAction } from "../actions";

type PO = { id: string; poNumber: string; status: string };
type Line = { id: string; description: string; qty: number; unit: string };

export function NewGrnForm({ pos, initialPoId, initialLines }: { pos: PO[]; initialPoId: string | null; initialLines: Line[] }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [poId, setPoId] = React.useState(initialPoId ?? "");
  const [notes, setNotes] = React.useState("");
  const [lines, setLines] = React.useState(initialLines.map((l) => ({
    poLineId: l.id, description: l.description, maxQty: l.qty, unit: l.unit,
    qtyReceived: 0, condition: "ok" as "ok" | "damaged" | "short" | "over",
  })));

  React.useEffect(() => {
    if (!poId) return;
    // Navigate to include poId so server reloads the lines.
    const url = new URL(window.location.href);
    if (url.searchParams.get("poId") !== poId) {
      url.searchParams.set("poId", poId);
      router.replace((url.pathname + "?" + url.searchParams.toString()) as never);
    }
  }, [poId, router]);

  function submit() {
    if (!poId) { toast.error("Pick a PO"); return; }
    start(async () => {
      const res = await createGrnAction({
        poId, conditionNotes: notes || undefined,
        lines: lines.map((l) => ({ poLineId: l.poLineId, qtyReceived: l.qtyReceived, condition: l.condition })),
      });
      if (res.ok) { toast.success("GRN created"); router.push(`/dashboard/procurement/goods-received/${res.id}`); }
      else toast.error("Failed", { description: res.error });
    });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">New Goods Received Note</h1>
      <div>
        <Label>Purchase order</Label>
        <Select value={poId} onValueChange={setPoId}>
          <SelectTrigger className="w-96"><SelectValue placeholder="Pick a PO…" /></SelectTrigger>
          <SelectContent>
            {pos.length === 0 && <SelectItem value="__none__" disabled>No POs awaiting delivery</SelectItem>}
            {pos.map((p) => <SelectItem key={p.id} value={p.id}>{p.poNumber} · {p.status}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {lines.length > 0 && (
        <div className="rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40"><tr><th className="p-2 text-left">Item</th><th className="p-2 text-right">Ordered</th><th className="p-2">Received</th><th className="p-2">Condition</th></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.poLineId} className="border-t">
                  <td className="p-2">{l.description}</td>
                  <td className="p-2 text-right">{l.maxQty} {l.unit}</td>
                  <td className="p-2"><Input type="number" min={0} value={l.qtyReceived} onChange={(e) => setLines((r) => r.map((x, k) => k === i ? { ...x, qtyReceived: Number(e.target.value) } : x))} className="w-20" /></td>
                  <td className="p-2">
                    <Select value={l.condition} onValueChange={(v) => setLines((r) => r.map((x, k) => k === i ? { ...x, condition: v as typeof l.condition } : x))}>
                      <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                      <SelectContent>{["ok", "damaged", "short", "over"].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div>
        <Label>Condition notes</Label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="mt-1 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" />
      </div>
      <Button onClick={submit} disabled={pending}>Create GRN</Button>
    </div>
  );
}
