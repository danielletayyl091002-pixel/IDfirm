"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { centsToSgd, sgdStringToCents } from "@/lib/utils";
import { Plus, Trash2 } from "lucide-react";
import { createSupplierInvoiceAction } from "../actions";

type Line = { description: string; qty: number; unit: string; unitPriceCents: number; totalCents: number };

export function NewSupplierInvoiceForm(props: {
  vendors: { id: string; name: string }[];
  pos: { id: string; poNumber: string; vendorId: string }[];
}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [vendorId, setVendorId] = React.useState("");
  const [poId, setPoId] = React.useState<string | "">("");
  const [invoiceNumber, setInvoiceNumber] = React.useState("");
  const [invoiceDate, setInvoiceDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [gst, setGst] = React.useState(0);
  const [lines, setLines] = React.useState<Line[]>([{ description: "", qty: 1, unit: "lot", unitPriceCents: 0, totalCents: 0 }]);
  const subtotal = lines.reduce((s, l) => s + l.totalCents, 0);
  const total = subtotal + gst;

  function upd(i: number, patch: Partial<Line>) {
    setLines((r) => {
      const next = [...r];
      next[i] = { ...next[i]!, ...patch } as Line;
      if (patch.qty !== undefined || patch.unitPriceCents !== undefined) next[i].totalCents = next[i].qty * next[i].unitPriceCents;
      return next;
    });
  }

  const filteredPos = vendorId ? props.pos.filter((p) => p.vendorId === vendorId) : props.pos;

  function submit() {
    if (!vendorId || !invoiceNumber || lines.some((l) => !l.description.trim())) { toast.error("Fill vendor, invoice #, and lines"); return; }
    start(async () => {
      const res = await createSupplierInvoiceAction({
        vendorId, poId: poId || null, invoiceNumber,
        invoiceDate, totalCents: total, gstCents: gst,
        lines,
      });
      if (res.ok) { toast.success("Supplier invoice created"); router.push(`/dashboard/procurement/supplier-invoices/${res.id}`); }
      else toast.error("Failed");
    });
  }

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">New supplier invoice</h1>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Vendor</Label>
          <Select value={vendorId} onValueChange={setVendorId}><SelectTrigger><SelectValue placeholder="Pick…" /></SelectTrigger>
            <SelectContent>{props.vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div>
          <Label>PO (optional)</Label>
          <Select value={poId || "__none__"} onValueChange={(v) => setPoId(v === "__none__" ? "" : v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">None</SelectItem>
              {filteredPos.map((p) => <SelectItem key={p.id} value={p.id}>{p.poNumber}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div><Label>Invoice #</Label><Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} /></div>
        <div><Label>Invoice date</Label><Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} /></div>
        <div>
          <Label>GST (SGD)</Label>
          <Input defaultValue={centsToSgd(gst)} onBlur={(e) => { const c = sgdStringToCents(e.target.value); if (c !== null) setGst(c); }} className="text-right" />
        </div>
      </div>
      <div className="rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40"><tr><th className="p-2 text-left">Description</th><th className="p-2">Qty</th><th className="p-2">Unit</th><th className="p-2">Unit price</th><th className="p-2">Total</th><th /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-t">
                <td className="p-2"><Input value={l.description} onChange={(e) => upd(i, { description: e.target.value })} /></td>
                <td className="p-2"><Input type="number" min={1} value={l.qty} onChange={(e) => upd(i, { qty: Number(e.target.value) })} className="w-20" /></td>
                <td className="p-2"><Input value={l.unit} onChange={(e) => upd(i, { unit: e.target.value })} className="w-20" /></td>
                <td className="p-2"><Input defaultValue={centsToSgd(l.unitPriceCents)} onBlur={(e) => { const c = sgdStringToCents(e.target.value); if (c !== null) upd(i, { unitPriceCents: c }); }} className="w-28 text-right" /></td>
                <td className="p-2 text-right font-mono">{centsToSgd(l.totalCents)}</td>
                <td className="p-2"><Button size="icon" variant="ghost" onClick={() => setLines((r) => r.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button size="sm" variant="outline" onClick={() => setLines((r) => [...r, { description: "", qty: 1, unit: "lot", unitPriceCents: 0, totalCents: 0 }])}><Plus className="mr-1 h-4 w-4" />Add line</Button>
      <div className="text-right text-sm">
        <div>Subtotal: <span className="font-mono">SGD {centsToSgd(subtotal)}</span></div>
        <div>GST: <span className="font-mono">SGD {centsToSgd(gst)}</span></div>
        <div className="font-semibold">Total: <span className="font-mono">SGD {centsToSgd(total)}</span></div>
      </div>
      <Button onClick={submit} disabled={pending}>Create invoice</Button>
    </div>
  );
}
