import type { IncidentSeverity, IncidentStatus } from "@/lib/db/schema";
import { StatusPill as UiStatusPill } from "@/components/ui/status-pill";
import type { StatusTone } from "@/lib/ui/status-tone";

const SEVERITY_TONE_MAP: Record<IncidentSeverity, StatusTone> = {
  near_miss: "muted",
  first_aid: "muted",
  minor: "pending",
  reportable: "destructive",
  major: "destructive",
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
    <UiStatusPill
      tone={SEVERITY_TONE_MAP[severity]}
      label={SEVERITY_LABEL[severity]}
      className={severity === "major" ? "font-semibold" : undefined}
    />
  );
}

export function severityRowClass(severity: IncidentSeverity): string {
  if (severity === "major" || severity === "reportable") return "bg-red-50/40 dark:bg-red-950/20";
  if (severity === "minor") return "bg-amber-50/40 dark:bg-amber-950/20";
  return "";
}

const STATUS_TONE_MAP: Record<IncidentStatus, StatusTone> = {
  reported: "pending",
  under_investigation: "info",
  mom_submitted: "info",
  closed: "success",
  pending_action: "destructive",
};

const STATUS_LABEL: Record<IncidentStatus, string> = {
  reported: "Reported",
  under_investigation: "Investigating",
  mom_submitted: "MOM submitted",
  closed: "Closed",
  pending_action: "Pending",
};

export function IncidentStatusPill({ status }: { status: IncidentStatus }) {
  return <UiStatusPill tone={STATUS_TONE_MAP[status]} label={STATUS_LABEL[status]} />;
}

export { SEVERITY_LABEL, STATUS_LABEL };
