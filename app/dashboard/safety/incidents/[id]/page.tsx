import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { getIncident, listAttachments } from "@/lib/db/queries/workplace-incidents";
import { db } from "@/lib/db/client";
import { events as eventsTbl } from "@/lib/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SeverityPill, IncidentStatusPill } from "../_parts/pills";
import { OverviewTab } from "./_tabs/overview";
import { InvestigationTab } from "./_tabs/investigation";
import { MOMTab } from "./_tabs/mom";
import { AttachmentsTab } from "./_tabs/attachments";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";

export const dynamic = "force-dynamic";

export default async function IncidentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "INCIDENT_REPORT")) redirect("/dashboard");

  const { id } = await params;
  const incident = await getIncident(s.firmId, id);
  if (!incident) notFound();

  const [attachments, activity] = await Promise.all([
    listAttachments(s.firmId, id),
    db.select().from(eventsTbl)
      .where(and(eq(eventsTbl.firmId, s.firmId), eq(eventsTbl.subjectType, "incident"), eq(eventsTbl.subjectId, id)))
      .orderBy(desc(eventsTbl.occurredAt)).limit(50),
  ]);

  const perms = {
    canInvestigate: hasPermission(s, "INCIDENT_INVESTIGATE"),
    canSubmitMOM: hasPermission(s, "INCIDENT_MOM_SUBMIT"),
  };
  const showMOM = incident.severity === "reportable" || incident.severity === "major";

  return (
    <div>
      <Link href="/dashboard/safety/incidents" className="mb-2 inline-block text-xs text-muted-foreground hover:underline">
        ← Back to incidents
      </Link>
      <PageHeader
        title={incident.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <SeverityPill severity={incident.severity} />
            <IncidentStatusPill status={incident.status} />
            {incident.projectName && (
              <Link href={`/dashboard/projects/${incident.projectId}`} className="text-muted-foreground hover:underline">
                · {incident.projectName}
              </Link>
            )}
          </span>
        }
      />

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="flex w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="investigation">Description &amp; RCA</TabsTrigger>
          {showMOM && <TabsTrigger value="mom">MOM submission</TabsTrigger>}
          <TabsTrigger value="attachments">Attachments ({attachments.length})</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <OverviewTab incident={incident} />
        </TabsContent>
        <TabsContent value="investigation" className="mt-4">
          <InvestigationTab incident={incident} canInvestigate={perms.canInvestigate} />
        </TabsContent>
        {showMOM && (
          <TabsContent value="mom" className="mt-4">
            <MOMTab incident={incident} canSubmit={perms.canSubmitMOM} />
          </TabsContent>
        )}
        <TabsContent value="attachments" className="mt-4">
          <AttachmentsTab incidentId={id} attachments={attachments} canEdit={perms.canInvestigate} />
        </TabsContent>
        <TabsContent value="activity" className="mt-4">
          <ContentCard>
            <ContentCardHeader title="Activity" subtitle={`${activity.length} event${activity.length === 1 ? "" : "s"}`} />
            <ContentCardBody>
              {activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No activity yet.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {activity.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0">
                      <span className="font-medium">{e.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{e.occurredAt.toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              )}
            </ContentCardBody>
          </ContentCard>
        </TabsContent>
      </Tabs>
    </div>
  );
}
