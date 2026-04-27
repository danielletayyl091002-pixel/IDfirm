import type { IncidentSeverity, IncidentStatus } from "@/lib/db/schema";

const SEVERITY_TONE: Record<IncidentSeverity, string> = {
  near_miss: "bg-muted text-muted-foreground",
  first_aid: "bg-muted text-muted-foreground",
  minor: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  reportable: "bg-destructive/15 text-destructive",
  major: "bg-destructive/15 text-destructive font-semibold",
};

const SEVERITY_LABEL: Record<IncidentSeverity, string> = {
  near_miss: "Near miss",
  first_aid: "First aid",
  minor: "Minor",
  reportable: "Reportable",
  major: "Major",
};

export function SeverityPill({ severity }: { severity: IncidentSeverity }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${SEVERITY_TONE[severity]}`}>
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

export function severityRowClass(severity: IncidentSeverity): string {
  if (severity === "major" || severity === "reportable") return "bg-red-50/40 dark:bg-red-950/20";
  if (severity === "minor") return "bg-amber-50/40 dark:bg-amber-950/20";
  return "";
}

const STATUS_TONE: Record<IncidentStatus, string> = {
  reported: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  under_investigation: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  mom_submitted: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  closed: "bg-success/15 text-success",
  pending_action: "bg-destructive/15 text-destructive",
};

const STATUS_LABEL: Record<IncidentStatus, string> = {
  reported: "Reported",
  under_investigation: "Investigating",
  mom_submitted: "MOM submitted",
  closed: "Closed",
  pending_action: "Pending",
};

export function IncidentStatusPill({ status }: { status: IncidentStatus }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_TONE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export { SEVERITY_LABEL, STATUS_LABEL };
