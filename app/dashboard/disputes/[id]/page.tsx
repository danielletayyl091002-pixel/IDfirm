import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { getDispute, listEvents } from "@/lib/db/queries/disputes";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Clock, Scale, Wallet } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { centsToSgd } from "@/lib/utils";
import { StatusPill, CategoryPill } from "../_parts/pills";
import { OverviewTab } from "./_tabs/overview";
import { CommunicationTab } from "./_tabs/communication";
import { ResponseTab } from "./_tabs/response";
import { EscalationTab } from "./_tabs/escalation";
import { ResolutionTab } from "./_tabs/resolution";

export const dynamic = "force-dynamic";

export default async function DisputeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "DISPUTE_VIEW")) redirect("/dashboard");

  const { id } = await params;
  const dispute = await getDispute(s.firmId, id);
  if (!dispute) notFound();
  const events = await listEvents(s.firmId, id);

  const perms = {
    canRespond: hasPermission(s, "DISPUTE_RESPOND"),
    canEscalate: hasPermission(s, "DISPUTE_ESCALATE"),
    canClose: hasPermission(s, "DISPUTE_CLOSE"),
  };

  const today = Date.now();
  const daysOpen = Math.max(0, Math.floor((today - new Date(dispute.raisedAt).getTime()) / 86_400_000));
  const statusDuration = dispute.responseSentAt
    ? Math.max(0, Math.floor((today - new Date(dispute.responseSentAt).getTime()) / 86_400_000))
    : daysOpen;

  return (
    <div>
      <Link href="/dashboard/disputes" className="mb-2 inline-block text-xs text-muted-foreground hover:underline">
        ← Back to disputes
      </Link>
      <PageHeader
        title={dispute.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <StatusPill status={dispute.status} />
            <CategoryPill category={dispute.category} />
            {dispute.projectName && (
              <Link href={`/dashboard/projects/${dispute.projectId}`} className="text-muted-foreground hover:underline">
                · {dispute.projectName}
              </Link>
            )}
          </span>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard label="Days open" value={daysOpen} icon={Clock} hint={`raised ${new Date(dispute.raisedAt).toLocaleDateString()}`} />
        <StatCard label="Status duration" value={`${statusDuration}d`} icon={Scale} hint={dispute.status} />
        <StatCard
          label="Amount in dispute"
          value={dispute.amountInDisputeCents != null ? centsToSgd(dispute.amountInDisputeCents) : "—"}
          icon={Wallet}
        />
      </div>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="flex w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="communication">Communication ({events.length})</TabsTrigger>
          <TabsTrigger value="response">Response</TabsTrigger>
          <TabsTrigger value="escalation">Escalation</TabsTrigger>
          <TabsTrigger value="resolution">Resolution</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <OverviewTab dispute={dispute} perms={perms} daysOpen={daysOpen} />
        </TabsContent>
        <TabsContent value="communication" className="mt-4">
          <CommunicationTab events={events} />
        </TabsContent>
        <TabsContent value="response" className="mt-4">
          <ResponseTab dispute={dispute} canRespond={perms.canRespond} />
        </TabsContent>
        <TabsContent value="escalation" className="mt-4">
          <EscalationTab dispute={dispute} canEscalate={perms.canEscalate} />
        </TabsContent>
        <TabsContent value="resolution" className="mt-4">
          <ResolutionTab dispute={dispute} canClose={perms.canClose} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
