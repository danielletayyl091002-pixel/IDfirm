"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin, NotebookPen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { addDailyLogFromTodayAction } from "../actions";
import type { TodayView } from "@/lib/db/queries/today-view";

export function ScheduleSection({
  visits, needLogs,
}: {
  visits: TodayView["todaysSiteVisits"];
  needLogs: TodayView["projectsNeedingDailyLog"];
}) {
  if (visits.length === 0 && needLogs.length === 0) return null;
  return (
    <section id="schedule" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader title="Today's schedule" subtitle={`${visits.length} site visits · ${needLogs.length} logs pending`} />
        <ContentCardBody>
          <div className="space-y-4">
            {visits.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Site visits</div>
                <ul className="space-y-2">
                  {visits.map((v) => (
                    <li key={v.projectId} className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm">
                      <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                      <Link href={`/dashboard/projects/${v.projectId}` as never} className="font-medium hover:underline">
                        {v.projectName}
                      </Link>
                      <span className="text-xs text-muted-foreground">· {v.phase.replace(/_/g, " ")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {needLogs.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Daily log needed</div>
                <ul className="space-y-2">
                  {needLogs.map((p) => <DailyLogRow key={p.projectId} row={p} />)}
                </ul>
              </div>
            )}
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

function DailyLogRow({ row }: { row: TodayView["projectsNeedingDailyLog"][number] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [workDescription, setWorkDescription] = React.useState("");
  const [issues, setIssues] = React.useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!workDescription.trim()) return;
    setPending(true);
    try {
      const res = await addDailyLogFromTodayAction({
        projectId: row.projectId, workDescription: workDescription.trim(),
        issues: issues.trim() || null,
      });
      if (res.ok) { toast.success("Log saved"); setOpen(false); router.refresh(); }
      else toast.error("Couldn't save", { description: res.error });
    } finally { setPending(false); }
  }

  return (
    <li className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-sm">
      <div className="min-w-0 flex items-center gap-2">
        <NotebookPen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <Link href={`/dashboard/projects/${row.projectId}` as never} className="truncate font-medium hover:underline">{row.projectName}</Link>
        <span className="shrink-0 text-xs text-muted-foreground">· {row.currentPhase.replace(/_/g, " ")}</span>
        {row.lastLogDate && <span className="shrink-0 text-[11px] text-muted-foreground">last: {row.lastLogDate}</span>}
      </div>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Add log</Button>
      {open && (
        <Dialog open onOpenChange={(o) => { if (!o && !pending) setOpen(false); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Daily log · {row.projectName}</DialogTitle>
              <DialogDescription>Log today's site activity. You can edit within 24h of creation.</DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="space-y-3">
              <div>
                <Label>Work description</Label>
                <textarea value={workDescription} onChange={(e) => setWorkDescription(e.target.value)} rows={3} required
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" autoFocus />
              </div>
              <div>
                <Label>Issues (optional)</Label>
                <textarea value={issues} onChange={(e) => setIssues(e.target.value)} rows={2}
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
                <Button type="submit" disabled={pending || !workDescription.trim()}>
                  {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save log
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </li>
  );
}
