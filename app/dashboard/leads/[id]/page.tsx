import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { getLead, listFirmUsers } from "@/lib/db/queries/leads";
import { listForEntity as listNotesForEntity } from "@/lib/db/queries/notes";
import { listForEntity as listTasksForEntity } from "@/lib/db/queries/tasks";
import { listTagsForEntity, listFirmTags } from "@/lib/db/queries/tags";
import { NotesPanel } from "@/components/notes/notes-panel";
import { TasksPanel } from "@/components/tasks/tasks-panel";
import { EntityTagsDisplay } from "@/components/tags/entity-tags-display";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { LeadActions } from "./lead-actions";
import { categoryLabels, hdbSubtypeLabels, hdbRoomTypeLabels, tenureLabels, categoryBadgeClass } from "@/lib/property/classification";
import type { PropertyCategory, HdbSubtype, HdbRoomType, TenureType } from "@/lib/db/schema";

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getDevSession();
  if (!session) redirect("/login");
  const { id } = await params;

  const [lead, firmUsers] = await Promise.all([
    getLead(session.firmId, id),
    listFirmUsers(session.firmId),
  ]);
  if (!lead) notFound();

  const [notes, tasks, currentTags, firmTags] = await Promise.all([
    listNotesForEntity(session.firmId, "lead", id),
    listTasksForEntity(session.firmId, "lead", id),
    listTagsForEntity(session.firmId, "lead", id),
    listFirmTags(session.firmId),
  ]);
  const userOptions = firmUsers.map((u) => ({ id: u.id, name: u.name }));

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <Link href="/dashboard/leads" className="text-xs text-muted-foreground hover:underline">← All leads</Link>
          <h1 className="mt-1 text-2xl font-semibold">{lead.name}</h1>
          <p className="text-sm text-muted-foreground">{lead.email} · {lead.phone}</p>
        </div>
        <LeadActions leadId={lead.id} currentStatus={lead.status} currentAssignee={lead.assignedTo} users={firmUsers} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card title="Property">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${categoryBadgeClass(lead.propertyCategory as PropertyCategory)}`}>
              {categoryLabels[lead.propertyCategory as PropertyCategory]}
            </span>
            {lead.conservationStatus && (
              <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs text-amber-900">Conservation</span>
            )}
            {lead.strataManaged && (
              <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs text-blue-900">Strata-managed</span>
            )}
          </div>
          <dl className="text-sm">
            {(lead.propertyCategory as PropertyCategory) === "hdb" && (
              <>
                <Row label="HDB scheme">{hdbSubtypeLabels[lead.hdbSubtype as HdbSubtype] ?? "—"}</Row>
                <Row label="Flat type">{hdbRoomTypeLabels[lead.hdbRoomType as HdbRoomType] ?? "—"}</Row>
              </>
            )}
            <Row label="Tenure">{tenureLabels[lead.tenure as TenureType] ?? "—"}</Row>
            <Row label="Floor area">{lead.floorAreaSqft ? `${lead.floorAreaSqft} sqft` : "—"}</Row>
            <Row label="Budget">{lead.budgetBand ?? "—"}</Row>
            <Row label="Timeline">{lead.timeline ?? "—"}</Row>
            <Row label="Address">{(lead.rawInput.propertyAddress as string) ?? "—"}</Row>
          </dl>
        </Card>
        <Card title="Status"><dl className="text-sm">
          <Row label="Status">{lead.status}</Row>
          <Row label="Assigned to">{lead.assignedToName ?? "unassigned"}</Row>
          <Row label="Referral">{(lead.rawInput.referralSource as string) || "—"}</Row>
          <Row label="PDPA consent">{lead.pdpaConsentAt ? new Date(lead.pdpaConsentAt).toLocaleString() : "—"}</Row>
        </dl></Card>
      </div>

      <Card title="Scope">
        <p className="whitespace-pre-wrap text-sm">{(lead.rawInput.scopeDescription as string) ?? "—"}</p>
      </Card>

      <Card title="Full raw input">
        <pre className="overflow-auto rounded bg-muted p-3 text-xs">
          {JSON.stringify(lead.rawInput, null, 2)}
        </pre>
      </Card>

      <EntityTagsDisplay entityType="lead" entityId={id} currentTags={currentTags} availableTags={firmTags} />

      <div className="grid gap-4 md:grid-cols-2">
        <ContentCard>
          <ContentCardHeader title="Tasks" subtitle={`${tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length} open`} />
          <ContentCardBody>
            <TasksPanel entityType="lead" entityId={id} initialTasks={tasks} users={userOptions} />
          </ContentCardBody>
        </ContentCard>
        <ContentCard>
          <ContentCardHeader title="Notes" subtitle={`${notes.length} note${notes.length === 1 ? "" : "s"}`} />
          <ContentCardBody>
            <NotesPanel entityType="lead" entityId={id} currentUserId={session.userId} initialNotes={notes} />
          </ContentCardBody>
        </ContentCard>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between py-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
