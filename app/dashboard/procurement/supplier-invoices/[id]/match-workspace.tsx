"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { centsToSgd } from "@/lib/utils";
import { saveManualMatchAction, approveSupplierInvoiceAction } from "../actions";
import { StatusPill } from "@/components/ui/status-pill";
import type { StatusTone } from "@/lib/ui/status-tone";

const MATCH_TONE: Record<MatchRow["status"], StatusTone> = {
  matched: "success",
  discrepancy: "destructive",
  unmatched: "muted",
};

type SiLine = { id: string; description: string; qty: number; unit: string; unitPriceCents: number; totalCents: number };
type PoLine = { id: string; description: string; qty: number; unit: string; unitPriceCents: number; totalCents: number };
type GrnLine = { id: string; poLineId: string; qtyReceived: number; condition: string };

type MatchRow = { invoiceLineId: string; poLineId: string | null; variancePct: number; status: "matched" | "discrepancy" | "unmatched" };

export function MatchWorkspace(props: {
  invoiceId: string; status: string; matchResult: Record<string, unknown> | null;
  siLines: SiLine[]; poLines: PoLine[]; grnLines: GrnLine[];
}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const initialRows: MatchRow[] = props.siLines.map((si) => ({
    invoiceLineId: si.id, poLineId: null, variancePct: 0, status: "unmatched",
  }));
  const storedLines = ((props.matchResult?.lines as MatchRow[] | undefined) ?? []).filter(Boolean);
  const [rows, setRows] = React.useState<MatchRow[]>(initialRows.map((r) => {
    const found = storedLines.find((s) => s.invoiceLineId === r.invoiceLineId);
    return found ?? r;
  }));

  function setPoLine(invoiceLineId: string, poLineId: string) {
    setRows((cur) => cur.map((r) => {
      if (r.invoiceLineId !== invoiceLineId) return r;
      const si = props.siLines.find((s) => s.id === invoiceLineId)!;
      const po = poLineId === "__none__" ? null : props.poLines.find((p) => p.id === poLineId) ?? null;
      if (!po) return { ...r, poLineId: null, status: "unmatched", variancePct: 0 };
      const variancePct = Math.abs((si.totalCents - po.totalCents) / Math.max(po.totalCents, 1)) * 100;
      const status: MatchRow["status"] = variancePct <= 2 ? "matched" : "discrepancy";
      return { ...r, poLineId: po.id, variancePct: Number(variancePct.toFixed(2)), status };
    }));
  }

  const anyUnmatched = rows.some((r) => r.status === "unmatched");
  const anyDiscrepancy = rows.some((r) => r.status === "discrepancy");
  const aggregate: "matched" | "discrepancy" | "matching" = anyUnmatched ? "matching" : anyDiscrepancy ? "discrepancy" : "matched";

  function saveMatch() {
    start(async () => {
      const res = await saveManualMatchAction(props.invoiceId, { lines: rows }, aggregate);
      if (res.ok) { toast.success(`Match saved: ${aggregate}`); router.refresh(); }
    });
  }
  function approve() {
    const reason = aggregate === "discrepancy" ? (window.prompt("Reason for approving despite discrepancy?") ?? undefined) : undefined;
    start(async () => {
      const res = await approveSupplierInvoiceAction(props.invoiceId, reason);
      if (res.ok) { toast.success("Approved"); router.refresh(); }
      else toast.error("Approve failed", { description: res.error });
    });
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase text-muted-foreground">3-way match</h2>
          <div className="flex gap-2">
            <Button size="sm" onClick={saveMatch} disabled={pending}>Save match ({aggregate})</Button>
            <Button size="sm" variant="secondary" onClick={approve} disabled={pending || !["matched", "discrepancy"].includes(props.status)}>Approve</Button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-md border p-3">
            <h3 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Invoice lines</h3>
            <ul className="space-y-2 text-xs">
              {props.siLines.map((l) => <li key={l.id}><span className="font-medium">{l.description}</span> — {l.qty} {l.unit} @ {centsToSgd(l.unitPriceCents)} = <span className="font-mono">{centsToSgd(l.totalCents)}</span></li>)}
            </ul>
          </div>
          <div className="rounded-md border p-3">
            <h3 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">PO lines</h3>
            <ul className="space-y-2 text-xs">
              {props.poLines.map((l) => <li key={l.id}><span className="font-medium">{l.description}</span> — {l.qty} {l.unit} @ {centsToSgd(l.unitPriceCents)}</li>)}
              {props.poLines.length === 0 && <li className="text-muted-foreground">No linked PO</li>}
            </ul>
          </div>
          <div className="rounded-md border p-3">
            <h3 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">GRN receipts</h3>
            <ul className="space-y-2 text-xs">
              {props.grnLines.map((l) => <li key={l.id}>PO line {l.poLineId.slice(0, 8)} — {l.qtyReceived} ({l.condition})</li>)}
              {props.grnLines.length === 0 && <li className="text-muted-foreground">No GRN yet</li>}
            </ul>
          </div>
        </div>
        <div className="rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40"><tr><th className="p-2 text-left">Invoice line</th><th className="p-2">Match to PO line</th><th className="p-2">Variance</th><th className="p-2">Status</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const si = props.siLines.find((s) => s.id === r.invoiceLineId)!;
                return (
                  <tr key={r.invoiceLineId} className="border-t">
                    <td className="p-2">{si.description}</td>
                    <td className="p-2">
                      <Select value={r.poLineId ?? "__none__"} onValueChange={(v) => setPoLine(r.invoiceLineId, v)}>
                        <SelectTrigger className="w-72"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">—</SelectItem>
                          {props.poLines.map((p) => <SelectItem key={p.id} value={p.id}>{p.description}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-2 text-right">{r.variancePct.toFixed(2)}%</td>
                    <td className="p-2">
                      <StatusPill tone={MATCH_TONE[r.status]} label={r.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
