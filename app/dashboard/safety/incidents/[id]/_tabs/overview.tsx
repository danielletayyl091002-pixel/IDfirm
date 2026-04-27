import Link from "next/link";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import type { IncidentRow } from "@/lib/db/queries/workplace-incidents";

export function OverviewTab({ incident }: { incident: IncidentRow }) {
  return (
    <ContentCard>
      <ContentCardHeader title="Incident overview" />
      <ContentCardBody>
        <dl className="grid gap-2 text-sm md:grid-cols-2">
          <Row k="Severity" v={incident.severity.replace(/_/g, " ")} />
          <Row k="Status" v={incident.status.replace(/_/g, " ")} />
          <Row k="Project" v={incident.projectName
            ? <Link className="text-primary hover:underline" href={`/dashboard/projects/${incident.projectId}`}>{incident.projectName}</Link>
            : "—"} />
          <Row k="Location at site" v={incident.locationAtSite ?? "—"} />
          <Row k="Occurred" v={new Date(incident.occurredAt).toLocaleString()} />
          <Row k="Reported" v={new Date(incident.reportedAt).toLocaleString()} />
          <Row k="Injured party" v={incident.injuredPartyName ?? "—"} />
          <Row k="Role" v={incident.injuredPartyRole ?? "—"} />
          <Row k="MOM Form 1A required" v={incident.momForm1aRequired ? "Yes" : "No"} />
          <Row k="MOM submitted" v={incident.momForm1aSubmittedAt
            ? new Date(incident.momForm1aSubmittedAt).toLocaleDateString()
            : "—"} />
          <Row k="MOM reference" v={incident.momForm1aReference ?? "—"} />
          <Row k="Closed" v={incident.closedAt ? new Date(incident.closedAt).toLocaleDateString() : "—"} />
        </dl>
        <div className="mt-4 rounded-md border bg-muted/40 p-3 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Description</div>
          <p className="mt-1 whitespace-pre-wrap">{incident.description}</p>
        </div>
        {incident.immediateActionTaken && (
          <div className="mt-3 rounded-md border bg-muted/40 p-3 text-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Immediate action taken</div>
            <p className="mt-1 whitespace-pre-wrap">{incident.immediateActionTaken}</p>
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed py-1 last:border-0">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}
