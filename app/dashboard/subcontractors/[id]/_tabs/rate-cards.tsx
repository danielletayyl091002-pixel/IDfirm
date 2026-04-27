"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/sonner";
import { addRateCardAction, supersedeRateCardAction } from "../../actions";
import type { Trade } from "@/lib/db/schema";

type Card = {
  id: string;
  trade: string;
  unit: string;
  rateCents: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  supersededById: string | null;
};

export function RateCardsTab({ subId, cards, canEdit }: { subId: string; cards: Card[]; canEdit: boolean }) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [trade, setTrade] = React.useState<Trade>("general");
  const [unit, setUnit] = React.useState("sqft");
  const [rate, setRate] = React.useState("0");

  const TRADES: Trade[] = ["carpentry","tiling","painting","electrical","plumbing","ceiling_partition","glasswork","aircon_mep","general","specialist"];

  async function add() {
    setPending(true);
    try {
      const r = await addRateCardAction({ subcontractorId: subId, trade, unit, rateCents: Math.round(Number(rate) * 100) });
      if (r.ok) { toast.success("Rate card added"); setAdding(false); setRate("0"); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  async function supersede(oldCardId: string) {
    const newRate = window.prompt("New rate (SGD per unit):");
    if (!newRate) return;
    const newUnit = window.prompt("Unit (default same):") ?? "sqft";
    setPending(true);
    try {
      const r = await supersedeRateCardAction(oldCardId, subId, {
        unit: newUnit, rateCents: Math.round(Number(newRate) * 100),
      });
      if (r.ok) { toast.success("Superseded"); router.refresh(); }
      else toast.error("Failed", { description: "message" in r ? r.message : r.error });
    } finally { setPending(false); }
  }

  return (
    <ContentCard>
      <ContentCardBody>
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">{cards.length} rate card{cards.length === 1 ? "" : "s"}</div>
          {canEdit && !adding && (
            <Button size="sm" onClick={() => setAdding(true)}><Plus className="mr-1 h-3 w-3" /> New rate card</Button>
          )}
        </div>
        {adding && (
          <div className="mb-4 rounded-md border bg-muted/30 p-3">
            <div className="grid gap-2 md:grid-cols-3">
              <div>
                <Label>Trade</Label>
                <select className="w-full rounded-md border bg-background p-2 text-sm" value={trade} onChange={(e) => setTrade(e.target.value as Trade)}>
                  {TRADES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div><Label>Unit</Label><Input value={unit} onChange={(e) => setUnit(e.target.value)} /></div>
              <div><Label>Rate (SGD)</Label><Input type="number" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} /></div>
            </div>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={add} disabled={pending}>
                {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Save
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
            </div>
          </div>
        )}
        {cards.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No rate cards yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Trade</TableHead><TableHead>Unit</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead>Effective</TableHead><TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cards.map((c) => {
                const current = c.effectiveTo === null;
                return (
                  <TableRow key={c.id}>
                    <TableCell>{c.trade}</TableCell>
                    <TableCell className="text-xs">{c.unit}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">${(c.rateCents / 100).toFixed(2)}</TableCell>
                    <TableCell className="text-xs">
                      {c.effectiveFrom} → {c.effectiveTo ?? <span className="text-success">current</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {canEdit && current && (
                        <Button size="sm" variant="ghost" onClick={() => supersede(c.id)} disabled={pending}>Supersede</Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
