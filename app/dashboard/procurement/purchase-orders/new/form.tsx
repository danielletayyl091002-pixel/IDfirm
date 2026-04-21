"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/sonner";
import { centsToSgd, sgdStringToCents } from "@/lib/utils";
import { Plus, Trash2 } from "lucide-react";
import { createBlankPoAction, createPoFromQuoteAction } from "../actions";

type AcceptedQuote = {
  id: string; projectId: string; projectName: string;
  lines: { position: number; description: string; qty: number; unit: string; unitPriceCents: number; totalCents: number }[];
};

type BlankLine = { description: string; qty: number; unit: string; unitPriceCents: number; totalCents: number };

export function NewPoForm(props: {
  vendors: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  acceptedQuotes: AcceptedQuote[];
}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();

  const [vendorId, setVendorId] = React.useState("");
  // --- from-quote tab ---
  const [quoteId, setQuoteId] = React.useState("");
  const selectedQuote = props.acceptedQuotes.find((q) => q.id === quoteId);
  const [pickedIdx, setPickedIdx] = React.useState<number[]>([]);
  function toggleIdx(i: number) { setPickedIdx((cur) => cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]); }

  // --- blank tab ---
  const [projectId, setProjectId] = React.useState("");
  const [blankLines, setBlankLines] = React.useState<BlankLine[]>([{ description: "", qty: 1, unit: "lot", unitPriceCents: 0, totalCents: 0 }]);
  function upd(i: number, patch: Partial<BlankLine>) {
    setBlankLines((r) => {
      const next = [...r];
      next[i] = { ...next[i]!, ...patch } as BlankLine;
      if (patch.qty !== undefined || patch.unitPriceCents !== undefined) next[i].totalCents = next[i].qty * next[i].unitPriceCents;
      return next;
    });
  }

  function submitFromQuote() {
    if (!quoteId || !vendorId || pickedIdx.length === 0) { toast.error("Pick quote, vendor, and at least one line"); return; }
    start(async () => {
      try {
        const res = await createPoFromQuoteAction({ quoteId, vendorId, lineIndices: pickedIdx });
        toast.success(`PO ${res.poNumber} created`);
        router.push(`/dashboard/procurement/purchase-orders/${res.id}`);
      } catch (e) { toast.error("Failed", { description: e instanceof Error ? e.message : "" }); }
    });
  }
  function submitBlank() {
    if (!vendorId || !projectId || blankLines.some((l) => !l.description.trim() || l.totalCents !== l.qty * l.unitPriceCents)) {
      toast.error("Fill vendor, project, and valid lines"); return;
    }
    start(async () => {
      try {
        const res = await createBlankPoAction({ projectId, vendorId, lines: blankLines });
        toast.success(`PO ${res.poNumber} created`);
        router.push(`/dashboard/procurement/purchase-orders/${res.id}`);
      } catch (e) { toast.error("Failed", { description: e instanceof Error ? e.message : "" }); }
    });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">New purchase order</h1>

      <div>
        <Label>Vendor</Label>
        <Select value={vendorId} onValueChange={setVendorId}>
          <SelectTrigger className="w-96"><SelectValue placeholder="Pick a vendor…" /></SelectTrigger>
          <SelectContent>{props.vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      <Tabs defaultValue="quote">
        <TabsList>
          <TabsTrigger value="quote">From quote</TabsTrigger>
          <TabsTrigger value="blank">Blank</TabsTrigger>
        </TabsList>

        <TabsContent value="quote" className="space-y-3">
          <div>
            <Label>Accepted quote</Label>
            <Select value={quoteId} onValueChange={(v) => { setQuoteId(v); setPickedIdx([]); }}>
              <SelectTrigger className="w-96"><SelectValue placeholder="Pick a quote…" /></SelectTrigger>
              <SelectContent>
                {props.acceptedQuotes.length === 0 && <SelectItem value="__none__" disabled>No accepted quotes</SelectItem>}
                {props.acceptedQuotes.map((q) => <SelectItem key={q.id} value={q.id}>{q.projectName} — {q.id.slice(0, 8)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {selectedQuote && (
            <div className="rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr><th className="w-10 p-2"></th><th className="p-2 text-left">Description</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Unit price</th><th className="p-2 text-right">Total</th></tr>
                </thead>
                <tbody>
                  {selectedQuote.lines.map((l, i) => (
                    <tr key={i} className="border-t">
                      <td className="p-2"><input type="checkbox" checked={pickedIdx.includes(i)} onChange={() => toggleIdx(i)} /></td>
                      <td className="p-2">{l.description}</td>
                      <td className="p-2 text-right">{l.qty} {l.unit}</td>
                      <td className="p-2 text-right font-mono">{centsToSgd(l.unitPriceCents)}</td>
                      <td className="p-2 text-right font-mono">{centsToSgd(l.totalCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Button onClick={submitFromQuote} disabled={pending}>Create PO from quote</Button>
        </TabsContent>

        <TabsContent value="blank" className="space-y-3">
          <div>
            <Label>Project</Label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger className="w-96"><SelectValue placeholder="Pick a project…" /></SelectTrigger>
              <SelectContent>{props.projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40"><tr><th className="p-2 text-left">Description</th><th className="p-2">Qty</th><th className="p-2">Unit</th><th className="p-2">Unit price (SGD)</th><th className="p-2">Total</th><th className="w-8"></th></tr></thead>
              <tbody>
                {blankLines.map((l, i) => (
                  <tr key={i} className="border-t">
                    <td className="p-2"><Input value={l.description} onChange={(e) => upd(i, { description: e.target.value })} /></td>
                    <td className="p-2"><Input type="number" min={1} value={l.qty} onChange={(e) => upd(i, { qty: Number(e.target.value) })} className="w-20" /></td>
                    <td className="p-2"><Input value={l.unit} onChange={(e) => upd(i, { unit: e.target.value })} className="w-20" /></td>
                    <td className="p-2"><Input defaultValue={centsToSgd(l.unitPriceCents)} onBlur={(e) => { const c = sgdStringToCents(e.target.value); if (c !== null) upd(i, { unitPriceCents: c }); }} className="w-28 text-right" /></td>
                    <td className="p-2 text-right font-mono">{centsToSgd(l.totalCents)}</td>
                    <td className="p-2"><Button size="icon" variant="ghost" onClick={() => setBlankLines((r) => r.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button size="sm" variant="outline" onClick={() => setBlankLines((r) => [...r, { description: "", qty: 1, unit: "lot", unitPriceCents: 0, totalCents: 0 }])}><Plus className="mr-1 h-4 w-4" /> Add line</Button>
          <div><Button onClick={submitBlank} disabled={pending}>Create blank PO</Button></div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
