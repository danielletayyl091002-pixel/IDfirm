"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, CloudSun, UserCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import type { DailyLogRow } from "@/lib/db/queries/daily-logs";
import { upsertDailyLogAction } from "../actions";

export function DailyLogsPanel({ projectId, initialLogs }: { projectId: string; initialLogs: DailyLogRow[] }) {
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<DailyLogRow | null>(null);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayLog = initialLogs.find((l) => l.logDate === todayStr);

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button size="sm" onClick={() => todayLog ? setEditing(todayLog) : setCreating(true)}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          {todayLog ? "Edit today's log" : "Add log for today"}
        </Button>
      </div>

      {initialLogs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No daily logs yet — click above to record today's site activity.</p>
      ) : (
        <ul className="space-y-3">
          {initialLogs.map((l) => <LogItem key={l.id} log={l} onEdit={setEditing} />)}
        </ul>
      )}

      {(creating || editing) && (
        <LogDialog
          projectId={projectId}
          initial={editing}
          onClose={(saved) => { setCreating(false); setEditing(null); if (saved) router.refresh(); }}
        />
      )}
    </div>
  );
}

function LogItem({ log, onEdit }: { log: DailyLogRow; onEdit: (l: DailyLogRow) => void }) {
  const ageHours = (Date.now() - new Date(log.createdAt).getTime()) / 3_600_000;
  const editable = ageHours <= 24;
  return (
    <li className="rounded-lg border bg-background p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold tabular-nums text-primary">{log.logDate}</span>
          {log.weather && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><CloudSun className="h-3 w-3" />{log.weather}</span>}
          {log.authorName && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><UserCircle2 className="h-3 w-3" />{log.authorName}</span>}
        </div>
        {editable && (
          <Button size="sm" variant="ghost" onClick={() => onEdit(log)}>Edit</Button>
        )}
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{log.workDescription}</p>
      {log.issues && (
        <div className="mt-2 rounded-md border-l-2 border-warning bg-warning/10 p-2 text-xs">
          <div className="flex items-start gap-1.5">
            <AlertTriangle className="mt-0.5 h-3 w-3 text-warning" />
            <span className="whitespace-pre-wrap">{log.issues}</span>
          </div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
        {log.workersOnSite != null && <span className="tabular-nums">{log.workersOnSite} workers</span>}
        {log.hoursWorked && <span className="tabular-nums">{log.hoursWorked}h</span>}
        {log.tradesPresent.length > 0 && <span>trades: {log.tradesPresent.join(", ")}</span>}
        {log.photos.length > 0 && <span className="tabular-nums">{log.photos.length} photo{log.photos.length === 1 ? "" : "s"}</span>}
      </div>
    </li>
  );
}

function LogDialog({ projectId, initial, onClose }: { projectId: string; initial: DailyLogRow | null; onClose: (saved: boolean) => void }) {
  const [logDate, setLogDate] = React.useState(initial?.logDate ?? new Date().toISOString().slice(0, 10));
  const [workDescription, setWorkDescription] = React.useState(initial?.workDescription ?? "");
  const [issues, setIssues] = React.useState(initial?.issues ?? "");
  const [weather, setWeather] = React.useState(initial?.weather ?? "");
  const [workersOnSite, setWorkersOnSite] = React.useState<string>(initial?.workersOnSite?.toString() ?? "");
  const [tradesPresent, setTradesPresent] = React.useState(initial?.tradesPresent?.join(", ") ?? "");
  const [hoursWorked, setHoursWorked] = React.useState<string>(initial?.hoursWorked ?? "");
  const [pending, setPending] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!workDescription.trim()) return;
    setPending(true);
    try {
      const res = await upsertDailyLogAction({
        projectId,
        logDate,
        workDescription: workDescription.trim(),
        issues: issues.trim() || null,
        weather: weather.trim() || null,
        workersOnSite: workersOnSite ? parseInt(workersOnSite, 10) : null,
        tradesPresent: tradesPresent.split(",").map((t) => t.trim()).filter(Boolean),
        hoursWorked: hoursWorked || null,
      });
      if (res.ok) { toast.success(res.created ? "Daily log created" : "Daily log updated"); onClose(true); }
      else toast.error("Couldn't save", { description: (res as { error: string }).error });
    } finally { setPending(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(false); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initial ? "Edit daily log" : "Add daily log"}</DialogTitle>
          <DialogDescription>One log per day, per project. Editable within 24h of creation.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div><Label>Date</Label><Input type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} disabled={!!initial} /></div>
            <div><Label>Weather</Label><Input value={weather} onChange={(e) => setWeather(e.target.value)} placeholder="e.g. sunny, light rain PM" maxLength={100} /></div>
          </div>
          <div>
            <Label>Work done today</Label>
            <textarea
              value={workDescription} onChange={(e) => setWorkDescription(e.target.value)}
              rows={4} maxLength={5000}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="Kitchen cabinetry carcass installed, pantry ready for countertop templating tomorrow."
              required
            />
          </div>
          <div>
            <Label>Issues / blockers (optional)</Label>
            <textarea
              value={issues} onChange={(e) => setIssues(e.target.value)}
              rows={2} maxLength={2000}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="Tiler arrived late; AC unit for living room wrong size — reordering from supplier."
            />
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div><Label>Workers on site</Label><Input type="number" min={0} max={500} value={workersOnSite} onChange={(e) => setWorkersOnSite(e.target.value)} /></div>
            <div><Label>Hours</Label><Input type="number" step="0.5" value={hoursWorked} onChange={(e) => setHoursWorked(e.target.value)} placeholder="8" /></div>
            <div><Label>Trades (comma-separated)</Label><Input value={tradesPresent} onChange={(e) => setTradesPresent(e.target.value)} placeholder="carpentry, tiling" /></div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onClose(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending || !workDescription.trim()}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
