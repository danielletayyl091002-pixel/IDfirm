"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { markBlackoutAction } from "../../actions";

type Entry = { id: string; startDate: string; endDate: string; kind: "available" | "booked" | "blackout"; notes: string | null };

export function AvailabilityTab({ subId, entries, canEdit }: { subId: string; entries: Entry[]; canEdit: boolean }) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [notes, setNotes] = React.useState("");

  async function add() {
    if (!start || !end) return;
    setPending(true);
    try {
      const r = await markBlackoutAction(subId, start, end, notes || null);
      if (r.ok) { toast.success("Blackout added"); setAdding(false); setStart(""); setEnd(""); setNotes(""); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  return (
    <ContentCard>
      <ContentCardBody>
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">{entries.length} availability segment{entries.length === 1 ? "" : "s"}</div>
          {canEdit && !adding && (
            <Button size="sm" onClick={() => setAdding(true)}><Plus className="mr-1 h-3 w-3" /> Mark blackout</Button>
          )}
        </div>
        {adding && (
          <div className="mb-4 rounded-md border bg-muted/30 p-3">
            <div className="grid gap-2 md:grid-cols-3">
              <div><Label>Start</Label><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
              <div><Label>End</Label><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
              <div><Label>Notes</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            </div>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={add} disabled={pending || !start || !end}>
                {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Save
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
            </div>
          </div>
        )}
        {entries.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No availability segments.</p>
        ) : (
          <ul className="space-y-1.5">
            {entries.map((e) => {
              const tone =
                e.kind === "booked" ? "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30" :
                e.kind === "blackout" ? "bg-destructive/10 text-destructive border-destructive/30" :
                "bg-success/10 text-success border-success/30";
              return (
                <li key={e.id} className={`rounded-md border px-3 py-2 text-sm ${tone}`}>
                  <span className="font-medium uppercase tracking-wider text-xs">{e.kind}</span>
                  <span className="ml-2 tabular-nums">{e.startDate} → {e.endDate}</span>
                  {e.notes && <span className="ml-2 text-xs italic">{e.notes}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
