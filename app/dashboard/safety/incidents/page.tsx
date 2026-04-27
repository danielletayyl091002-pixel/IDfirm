import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { listIncidents, listOverdueMOM } from "@/lib/db/queries/workplace-incidents";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { IncidentSeverity, IncidentStatus } from "@/lib/db/schema";
import { SeverityPill, IncidentStatusPill, severityRowClass } from "./_parts/pills";

const SEVERITY_VALUES: IncidentSeverity[] = ["near_miss", "first_aid", "minor", "reportable", "major"];
const STATUS_VALUES: IncidentStatus[] = ["reported", "under_investigation", "mom_submitted", "closed", "pending_action"];

const SEVERITY_LABELS: Record<IncidentSeverity, string> = {
  near_miss: "Near miss",
  first_aid: "First aid",
  minor: "Minor",
  reportable: "Reportable",
  major: "Major",
};
const STATUS_LABELS: Record<IncidentStatus, string> = {
  reported: "Reported",
  under_investigation: "Under investigation",
  mom_submitted: "MOM submitted",
  closed: "Closed",
  pending_action: "Pending action",
};

export const dynamic = "force-dynamic";

export default async function IncidentsPage({
  searchParams,
}: { searchParams: Promise<{ severity?: string; status?: string; mom?: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "INCIDENT_REPORT")) redirect("/dashboard");

  const sp = await searchParams;
  const severity = SEVERITY_VALUES.includes(sp.severity as IncidentSeverity) ? (sp.severity as IncidentSeverity) : undefined;
  const status = STATUS_VALUES.includes(sp.status as IncidentStatus) ? (sp.status as IncidentStatus) : undefined;
  const momOnly = sp.mom === "overdue";

  const allRows = momOnly
    ? await listOverdueMOM(s.firmId)
    : await listIncidents(s.firmId, { severity, status });
  const rows = momOnly && (severity || status)
    ? allRows.filter((r) => (!severity || r.severity === severity) && (!status || r.status === status))
    : allRows;

  return (
    <div>
      <PageHeader
        title="Safety incidents"
        subtitle="Workplace incidents, MOM Form 1A submissions, RCA tracking."
      />

      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <FilterPill label="All severities" k="severity" v={null} active={!severity} sp={sp} />
        {SEVERITY_VALUES.map((sv) => (
          <FilterPill key={sv} label={SEVERITY_LABELS[sv]} k="severity" v={sv} active={severity === sv} sp={sp} />
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <FilterPill label="All statuses" k="status" v={null} active={!status} sp={sp} />
        {STATUS_VALUES.map((st) => (
          <FilterPill key={st} label={STATUS_LABELS[st]} k="status" v={st} active={status === st} sp={sp} />
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <FilterPill label="All" k="mom" v={null} active={!momOnly} sp={sp} />
        <FilterPill label="MOM Form 1A overdue (>7d)" k="mom" v="overdue" active={momOnly} sp={sp} />
      </div>

      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={ShieldAlert}
            title="No incidents match these filters"
            description="Adjust filters or report a new incident from a project."
          />
        </ContentCard>
      ) : (
        <ContentCard padded={false}>
          <ContentCardBody padded={false}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Occurred</TableHead>
                  <TableHead>MOM</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id} className={severityRowClass(r.severity)}>
                    <TableCell>
                      <Link href={`/dashboard/safety/incidents/${r.id}`} className="text-primary hover:underline">{r.title}</Link>
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.projectName
                        ? <Link href={`/dashboard/projects/${r.projectId}`} className="hover:underline">{r.projectName}</Link>
                        : "—"}
                    </TableCell>
                    <TableCell><SeverityPill severity={r.severity} /></TableCell>
                    <TableCell><IncidentStatusPill status={r.status} /></TableCell>
                    <TableCell className="text-xs tabular-nums">{new Date(r.occurredAt).toLocaleDateString()}</TableCell>
                    <TableCell className="text-xs">
                      {!r.momForm1aRequired ? "—" :
                       r.momForm1aSubmittedAt ? <span className="text-success">submitted</span> :
                       <span className="text-destructive">pending</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ContentCardBody>
        </ContentCard>
      )}
    </div>
  );
}

function FilterPill({
  label, k, v, active, sp,
}: { label: string; k: string; v: string | null; active: boolean; sp: Record<string, string | undefined> }) {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(sp)) {
    if (key === k || val === undefined) continue;
    params.set(key, val);
  }
  if (v) params.set(k, v);
  const href = `/dashboard/safety/incidents?${params.toString()}`;
  return (
    <Link
      href={href as never}
      className={`rounded-full border px-3 py-1 transition-colors ${
        active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}
