"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { completeTaskFromTodayAction } from "../actions";
import type { TodayView } from "@/lib/db/queries/today-view";

export function TasksSection({
  overdue, today,
}: {
  overdue: TodayView["overdueTasks"];
  today: TodayView["tasksDueToday"];
}) {
  if (overdue.length === 0 && today.length === 0) return null;
  return (
    <section id="tasks" className="scroll-mt-20 grid gap-4 md:grid-cols-2">
      <ContentCard className="border-destructive/40">
        <ContentCardHeader title="Overdue" subtitle={`${overdue.length} open`} />
        <ContentCardBody>
          {overdue.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing overdue.</p>
          ) : (
            <ul className="space-y-2">
              {overdue.map((t) => (
                <TaskRow key={t.id} id={t.id} title={t.title} entityTitle={t.entityTitle} entityId={t.entityTitle ? null : null}
                  meta={`${t.daysOverdue}d overdue · ${t.priority}`} tone="red" />
              ))}
            </ul>
          )}
        </ContentCardBody>
      </ContentCard>
      <ContentCard className="border-primary/40">
        <ContentCardHeader title="Due today" subtitle={`${today.length} open`} />
        <ContentCardBody>
          {today.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing due today.</p>
          ) : (
            <ul className="space-y-2">
              {today.map((t) => (
                <TaskRow key={t.id} id={t.id} title={t.title} entityTitle={t.entityTitle} entityId={null}
                  meta={t.priority} tone="emerald" />
              ))}
            </ul>
          )}
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

function TaskRow({ id, title, entityTitle, meta, tone }: {
  id: string; title: string; entityTitle: string | null | undefined;
  entityId: string | null; meta: string; tone: "red" | "emerald";
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function complete(e: React.MouseEvent | React.ChangeEvent) {
    e.preventDefault();
    setPending(true);
    try {
      const res = await completeTaskFromTodayAction(id);
      if (res.ok) { toast.success("Task completed"); router.refresh(); }
      else toast.error("Couldn't complete task");
    } finally { setPending(false); }
  }

  const accent = tone === "red" ? "text-destructive" : "text-primary";

  return (
    <li className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-2">
      <button
        type="button" onClick={complete as never} disabled={pending}
        className="text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        aria-label="Complete task"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{title}</div>
        <div className="truncate text-[11px] text-muted-foreground">
          {entityTitle ? <Link href="/dashboard/my-tasks" className="hover:underline">{entityTitle}</Link> : null}
          {entityTitle ? " · " : ""}<span className={accent}>{meta}</span>
        </div>
      </div>
    </li>
  );
}
