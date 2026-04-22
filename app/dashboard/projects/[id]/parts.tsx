import { CalendarClock } from "lucide-react";
import { PROJECT_PHASES, PHASE_LABELS, phaseIndex, type ProjectPhase } from "@/lib/project-execution/phases";

/**
 * Leaf presentational components for the project detail page. Split out so
 * page.tsx stays under the 300-line cap.
 */

export function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}

export function LinkedSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b last:border-0">
      <div className="px-6 pb-2 pt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</div>
      {children}
    </section>
  );
}

export function StatusBadge({ status }: { status: "active" | "on_hold" | "completed" | "cancelled" }) {
  const cls = ({
    active: "bg-success/15 text-success",
    on_hold: "bg-warning/20 text-warning-foreground",
    completed: "bg-muted text-muted-foreground",
    cancelled: "bg-destructive/15 text-destructive",
  } as const)[status];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{status.replace("_", " ")}</span>;
}

/**
 * Horizontal phase progression strip — a lightweight Gantt-style visualisation.
 * Each phase is a pill; past phases filled, current outlined+filled, future
 * phases muted.
 */
export function PhaseStrip({ current }: { current: ProjectPhase }) {
  const curI = phaseIndex(current);
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
      {PROJECT_PHASES.map((p, i) => {
        const isPast = i < curI;
        const isCurrent = i === curI;
        const base = "flex-shrink-0 rounded-full px-3 py-1 text-xs font-medium tracking-tight";
        const cls = isCurrent
          ? "bg-primary text-primary-foreground shadow-sm"
          : isPast
          ? "bg-primary/20 text-primary"
          : "bg-muted text-muted-foreground";
        return (
          <span key={p} className={`${base} ${cls}`} title={PHASE_LABELS[p]}>
            {PHASE_LABELS[p]}
          </span>
        );
      })}
      <span className="ml-2 inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
        <CalendarClock className="h-3 w-3" />
        phase {curI + 1} of {PROJECT_PHASES.length}
      </span>
    </div>
  );
}
