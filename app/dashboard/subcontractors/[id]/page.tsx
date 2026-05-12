import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { getSubcontractor } from "@/lib/db/queries/subcontractors";
import { getMetrics } from "@/lib/db/queries/subcontractor-metrics";
import { listAvailability } from "@/lib/db/queries/subcontractor-availability";
import { listWorkers } from "@/lib/db/queries/subcontractor-workers";
import { listAssignments } from "@/lib/db/queries/subcontractor-assignments";
import { listRatings } from "@/lib/db/queries/subcontractor-ratings";
import { db } from "@/lib/db/client";
import { events as eventsTbl } from "@/lib/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { StatCard } from "@/components/layout/stat-card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Hammer, ShieldCheck, Star, Wrench, Calendar } from "lucide-react";
import { StatusPill, ReliabilityPill } from "../_parts/pills";
import { OverviewTab } from "./_tabs/overview";
import { WorkersTab } from "./_tabs/workers";
import { RateCardsTab } from "./_tabs/rate-cards";
import { AssignmentsTab } from "./_tabs/assignments";
import { AvailabilityTab } from "./_tabs/availability";
import { ComplianceTab } from "./_tabs/compliance";
import { RatingsTab } from "./_tabs/ratings";

export const dynamic = "force-dynamic";

export default async function SubcontractorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "SUBCONTRACTOR_VIEW")) redirect("/dashboard");

  const { id } = await params;
  const detail = await getSubcontractor(s.firmId, id);
  if (!detail) notFound();

  const [metrics, workers, availability, assignments, ratings, activity] = await Promise.all([
    getMetrics(s.firmId, id),
    listWorkers(s.firmId, id),
    listAvailability(s.firmId, id),
    listAssignments(s.firmId, { subcontractorId: id }),
    listRatings(s.firmId, id),
    db.select().from(eventsTbl)
      .where(and(eq(eventsTbl.firmId, s.firmId), eq(eventsTbl.subjectType, "subcontractor"), eq(eventsTbl.subjectId, id)))
      .orderBy(desc(eventsTbl.occurredAt)).limit(50),
  ]);

  const canEdit = hasPermission(s, "SUBCONTRACTOR_EDIT");
  const canBlacklist = hasPermission(s, "SUBCONTRACTOR_BLACKLIST");
  const canRateCard = hasPermission(s, "SUBCONTRACTOR_RATE_CARD_EDIT");
  // Slice multi-role-audit (SS-C1): WORK_PERMIT_EDIT separately granted
  // to site_supervisor (workers list isn't project-scoped — see
  // _tabs/workers.tsx note).
  const canEditPermit = hasPermission(s, "WORK_PERMIT_EDIT");

  return (
    <div>
      <Link href="/dashboard/subcontractors" className="mb-2 inline-block text-xs text-muted-foreground hover:text-foreground hover:underline">
        ← Back to subcontractors
      </Link>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            {detail.sub.preferred && <span className="text-amber-500">★</span>}
            <span>{detail.sub.name}</span>
            <StatusPill status={detail.sub.status} />
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {detail.sub.companyName && <span className="text-muted-foreground">{detail.sub.companyName}</span>}
            {detail.sub.trades.map((t) => (
              <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs">{t}</span>
            ))}
          </span>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Reliability" value={<ReliabilityPill bps={metrics?.reliabilityScoreBps ?? null} />} icon={Star} />
        <StatCard label="Total assignments" value={metrics?.totalAssignments ?? 0} icon={Hammer} />
        <StatCard label="Active" value={metrics?.activeAssignments ?? 0} icon={Wrench} />
        <StatCard label="Compliance" value={`${(metrics?.complianceCurrencyBps ?? 0) / 100}%`} icon={ShieldCheck} />
      </div>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="flex w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="workers">Workers ({workers.length})</TabsTrigger>
          <TabsTrigger value="rate-cards">Rate cards ({detail.rateCards.length})</TabsTrigger>
          <TabsTrigger value="assignments">Assignments ({assignments.length})</TabsTrigger>
          <TabsTrigger value="availability">Availability</TabsTrigger>
          <TabsTrigger value="compliance">Compliance ({detail.complianceDocs.length})</TabsTrigger>
          <TabsTrigger value="ratings">Ratings ({ratings.length})</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <OverviewTab sub={detail.sub} metrics={metrics} canEdit={canEdit} canBlacklist={canBlacklist} />
        </TabsContent>
        <TabsContent value="workers" className="mt-4">
          <WorkersTab subId={id} workers={workers} canEdit={canEdit} canEditPermit={canEditPermit} />
        </TabsContent>
        <TabsContent value="rate-cards" className="mt-4">
          <RateCardsTab subId={id} cards={detail.rateCards} canEdit={canRateCard} />
        </TabsContent>
        <TabsContent value="assignments" className="mt-4">
          <AssignmentsTab assignments={assignments} />
        </TabsContent>
        <TabsContent value="availability" className="mt-4">
          <AvailabilityTab subId={id} entries={availability} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="compliance" className="mt-4">
          <ComplianceTab subId={id} docs={detail.complianceDocs} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="ratings" className="mt-4">
          <RatingsTab ratings={ratings} />
        </TabsContent>
        <TabsContent value="activity" className="mt-4">
          <ContentCard>
            <ContentCardHeader title="Activity" subtitle={`${activity.length} recent event${activity.length === 1 ? "" : "s"}`} />
            <ContentCardBody>
              {activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No activity yet.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {activity.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0 last:pb-0">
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
      <Calendar className="hidden" />
    </div>
  );
}
