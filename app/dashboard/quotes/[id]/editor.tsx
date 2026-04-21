"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/sonner";
import { centsToSgd, sgdStringToCents } from "@/lib/utils";
import { saveQuoteLinesAction } from "../actions";
import { Trash2, Plus } from "lucide-react";

type Line = {
  position: number;
  category: string;
  description: string;
  qty: number;
  unit: string;
  unitPriceCents: number;
  totalCents: number;
  sourceMaterialId: string | null;
  reasoning: string | null;
  confidenceScoreBps: number | null;
};

export function QuoteEditor(props: {
  quoteId: string;
  initialLines: Line[];
  initialMarginPctBps: number;
  initialSubtotalCents: number;
  initialGstCents: number;
  initialTotalCents: number;
  readOnly?: boolean;
}) {
  const readOnly = props.readOnly ?? false;
  const router = useRouter();
  const [lines, setLines] = React.useState<Line[]>(props.initialLines);
  const [pending, startTransition] = React.useTransition();

  const subtotal = lines.reduce((s, l) => s + l.totalCents, 0);
  const gst = Math.round((subtotal * 900) / 10_000);
  const total = subtotal + gst;

  function update(i: number, patch: Partial<Line>) {
    setLines((curr) => {
      const next = [...curr];
      const row = { ...next[i]!, ...patch } as Line;
      if (patch.qty !== undefined || patch.unitPriceCents !== undefined) {
        row.totalCents = row.qty * row.unitPriceCents;
      }
      next[i] = row;
      return next;
    });
  }

  function addLine() {
    setLines((curr) => [
      ...curr,
      {
        position: curr.length + 1,
        category: "general",
        description: "",
        qty: 1,
        unit: "pc",
        unitPriceCents: 0,
        totalCents: 0,
        sourceMaterialId: null,
        reasoning: null,
        confidenceScoreBps: null,
      },
    ]);
  }

  function removeLine(i: number) {
    setLines((curr) => curr.filter((_, idx) => idx !== i).map((l, k) => ({ ...l, position: k + 1 })));
  }

  function save() {
    // Client-side margin stub — server recomputes from trusted costs and
    // rejects if drift. We pass 0 here because we don't have cost basis
    // client-side; the server will compute the authoritative value.
    const clientMarginBps = 0;
    startTransition(async () => {
      const res = await saveQuoteLinesAction(props.quoteId, lines, clientMarginBps);
      if (res.ok) {
        toast.success("Quote saved");
        router.refresh();
      } else if (res.error === "margin_mismatch") {
        // Server rejected our claim — retry with the server's authoritative value.
        const retry = await saveQuoteLinesAction(props.quoteId, lines, res.serverMarginBps ?? 0);
        if (retry.ok) {
          toast.success("Quote saved (margin realigned)");
          router.refresh();
        } else {
          toast.error("Save failed", { description: retry.error ?? "unknown" });
        }
      } else {
        toast.error("Save failed", { description: res.error });
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Qty</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead className="text-right">Unit price (SGD)</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="w-10"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l, i) => (
              <TableRow key={i}>
                <TableCell>{l.position}</TableCell>
                <TableCell>
                  <Input value={l.description} onChange={(e) => update(i, { description: e.target.value })} />
                  {l.reasoning && <div className="mt-1 text-[10px] text-muted-foreground">agent: {l.reasoning}</div>}
                </TableCell>
                <TableCell>
                  <Input type="number" min={1} value={l.qty} onChange={(e) => update(i, { qty: Number(e.target.value) })} className="w-20" />
                </TableCell>
                <TableCell>
                  <Input value={l.unit} onChange={(e) => update(i, { unit: e.target.value })} className="w-20" />
                </TableCell>
                <TableCell className="text-right">
                  <Input
                    inputMode="decimal"
                    defaultValue={centsToSgd(l.unitPriceCents)}
                    onBlur={(e) => {
                      const c = sgdStringToCents(e.target.value);
                      if (c !== null) update(i, { unitPriceCents: c });
                    }}
                    className="w-28 text-right"
                  />
                </TableCell>
                <TableCell className="text-right font-medium">{centsToSgd(l.totalCents)}</TableCell>
                <TableCell>
                  <Button size="icon" variant="ghost" onClick={() => removeLine(i)}><Trash2 className="h-4 w-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between">
        <Button size="sm" variant="outline" onClick={addLine}><Plus className="mr-1 h-4 w-4" /> Add line</Button>
        <div className="space-y-1 text-right text-sm">
          <div>Subtotal: <span className="font-mono">SGD {centsToSgd(subtotal)}</span></div>
          <div>GST 9%: <span className="font-mono">SGD {centsToSgd(gst)}</span></div>
          <div className="font-semibold">Total: <span className="font-mono">SGD {centsToSgd(total)}</span></div>
        </div>
      </div>

      {!readOnly && (
        <div className="flex justify-end">
          <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save quote"}</Button>
        </div>
      )}
    </div>
  );
}
