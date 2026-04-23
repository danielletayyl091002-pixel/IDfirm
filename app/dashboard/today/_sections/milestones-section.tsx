"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Flag, Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { sendSignoffRequestAction } from "../actions";
import type { TodayView } from "@/lib/db/queries/today-view";

export function MilestonesSection({
  overdue, signoff, upcoming,
}: {
  overdue: TodayView["overdueMilestones"];
  signoff: TodayView["milestonesNeedingSignoff"];
  upcoming: TodayView["upcomingMilestonesThisWeek"];
}) {
  if (overdue.length === 0 && signoff.length === 0 && upcoming.length === 0) return null;

  const grouped = groupByProject([...overdue.map((m) => ({ ...m, kind: "overdue" as const })),
    ...signoff.map((m) => ({ ...m, kind: "signoff" as const, targetDate: null, daysOverdue: null })),
    ...upcoming.map((m) => ({ ...m, kind: "upcoming" as const, daysOverdue: null }))]);

  return (
    <section id="milestones" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader title="Milestones" subtitle={`${overdue.length} overdue · ${signoff.length} awaiting signoff · ${upcoming.length} upcoming this week`} />
        <ContentCardBody>
          <div className="space-y-4">
            {Array.from(grouped.entries()).map(([projectId, entries]) => (
              <ProjectMilestoneGroup key={projectId} projectId={projectId}
                projectName={entries[0]?.projectName ?? "Project"} items={entries} />
            ))}
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

type Grouped = {
  id: string; projectId: string; projectName: string; title: string;
  kind: "overdue" | "signoff" | "upcoming";
  targetDate?: string | null;
  daysOverdue: number | null;
};

function groupByProject(items: Grouped[]): Map<string, Grouped[]> {
  const m = new Map<string, Grouped[]>();
  for (const it of items) {
    const arr = m.get(it.projectId) ?? [];
    arr.push(it);
    m.set(it.projectId, arr);
  }
  return m;
}

function ProjectMilestoneGroup({ projectId, projectName, items }: {
  projectId: string; projectName: string; items: Grouped[];
}) {
  return (
    <div className="rounded-lg border bg-background p-3">
      <div className="mb-2 flex items-center justify-between">
        <Link href={`/dashboard/projects/${projectId}` as never}
          className="text-sm font-semibold hover:underline">{projectName}</Link>
      </div>
      <ul className="space-y-1.5">
        {items.map((m) => <MilestoneItem key={`${m.kind}-${m.id}`} item={m} />)}
      </ul>
    </div>
  );
}

function MilestoneItem({ item }: { item: Grouped }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function sendSignoff() {
    setPending(true);
    try {
      const res = await sendSignoffRequestAction(item.id, item.projectId);
      if (res.ok) { toast.success("Signoff request logged"); router.refresh(); }
      else toast.error("Couldn't send");
    } finally { setPending(false); }
  }

  const toneCls = item.kind === "overdue" ? "text-destructive"
    : item.kind === "signoff" ? "text-amber-600 dark:text-amber-400"
    : "text-muted-foreground";

  return (
    <li className="flex items-center justify-between gap-2 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <Flag className={`h-3.5 w-3.5 shrink-0 ${toneCls}`} />
        <span className="truncate">{item.title}</span>
        <span className={`shrink-0 text-[11px] ${toneCls}`}>
          {item.kind === "overdue" ? `${item.daysOverdue}d overdue`
            : item.kind === "signoff" ? "Needs signoff"
            : item.targetDate ? `due ${item.targetDate}` : ""}
        </span>
      </div>
      {item.kind === "signoff" && (
        <Button size="sm" variant="outline" onClick={sendSignoff} disabled={pending}>
          {pending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Send className="mr-1 h-3 w-3" />}
          Request signoff
        </Button>
      )}
    </li>
  );
}
