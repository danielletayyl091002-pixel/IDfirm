import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Clock, Target, Wallet, CheckCircle2, AlertTriangle } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { getProjectWithRelations } from "@/lib/db/queries/projects";
import { PHASE_LABELS, phaseProgress, type ProjectPhase } from "@/lib/project-execution/phases";
import { KV, LinkedSection, StatusBadge, PhaseStrip } from "./parts";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { StatCard } from "@/components/layout/stat-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { PhaseTransitionPanel } from "./phase-panel";
import { MilestonesPanel } from "./milestones-panel";
import { NotesPanel } from "@/components/notes/notes-panel";
import { TasksPanel } from "@/components/tasks/tasks-panel";
import { EntityTagsDisplay } from "@/components/tags/entity-tags-display";
import { listForEntity as listNotesForEntity } from "@/lib/db/queries/notes";
import { listForEntity as listTasksForEntity } from "@/lib/db/queries/tasks";
import { listTagsForEntity, listFirmTags } from "@/lib/db/queries/tags";
import { listFirmUsersBasic } from "@/lib/db/queries/projects";
import { listLogsForProject } from "@/lib/db/queries/daily-logs";
import { getProjectMetrics } from "@/lib/db/queries/metrics";
import { DailyLogsPanel } from "./daily-logs-panel";
import { LinkedEntitiesPanel } from "@/components/linked-entities/linked-panel";
import { listPermitsForProject } from "@/lib/db/queries/permits";
import { PermitsPanel } from "./permits-panel";
import { listAssignments, detectScheduleConflicts } from "@/lib/db/queries/subcontractor-assignments";
import { listByTrade } from "@/lib/db/queries/subcontractors";
import { SubcontractorsPanel } from "./subcontractors-panel";
import { listDisputes } from "@/lib/db/queries/disputes";
import { getByProject as getDepositByProject, listSchedule as listDepositSchedule } from "@/lib/db/queries/deposit-protection";
import { ProjectDisputesSection } from "./_tabs/disputes-section";
import { DepositProtectionCard } from "./_overview/deposit-protection-card";
import { firms } from "@/lib/db/schema";
import { db } from "@/lib/db/client";
import { eq } from "drizzle-orm";
import type { Trade } from "@/lib/db/schema";
import { categoryLabels, hdbSubtypeLabels, hdbRoomTypeLabels, tenureLabels, categoryBadgeClass } from "@/lib/property/classification";
import type { PropertyCategory, HdbSubtype, HdbRoomType, TenureType } from "@/lib/db/schema";
import { hasPermission } from "@/lib/auth/permissions";
import { sessionWithRole } from "@/lib/auth/with-permission";

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const data = await getProjectWithRelations(s.firmId, id);
  if (!data) notFound();

  const { project, client, owner, supervisor, milestones, transitions, quotes, contracts, invoices, events } = data;

  const [notes, tasks, currentTags, firmTags, firmUsers, dailyLogs, metrics, projectPermits, sessionForPerms] = await Promise.all([
    listNotesForEntity(s.firmId, "project", id),
    listTasksForEntity(s.firmId, "project", id),
    listTagsForEntity(s.firmId, "project", id),
    listFirmTags(s.firmId),
    listFirmUsersBasic(s.firmId),
    listLogsForProject(s.firmId, id),
    getProjectMetrics(s.firmId, id),
    listPermitsForProject(s.firmId, id),
    sessionWithRole().catch(() => null),
  ]);
  const canCreatePermit = sessionForPerms ? hasPermission(sessionForPerms, "PERMIT_CREATE") : false;
  const canViewPermits = sessionForPerms ? hasPermission(sessionForPerms, "PERMIT_VIEW") : false;
  const canViewSubs = sessionForPerms ? hasPermission(sessionForPerms, "SUBCONTRACTOR_VIEW") : false;
  const canAssignSubs = sessionForPerms
    ? hasPermission(sessionForPerms, "SUBCONTRACTOR_ASSIGN", { ownerId: project.ownerUserId ?? undefined })
    : false;
  const canApproveSubs = sessionForPerms ? hasPermission(sessionForPerms, "SUBCONTRACTOR_APPROVE_ASSIGNMENT") : false;
  const canViewDisputes = sessionForPerms ? hasPermission(sessionForPerms, "DISPUTE_VIEW") : false;
  const canRaiseDispute = sessionForPerms ? hasPermission(sessionForPerms, "DISPUTE_RAISE") : false;
  const canReleaseDeposit = sessionForPerms ? hasPermission(sessionForPerms, "DEPOSIT_RELEASE") : false;

  // Disputes scoped to this project (independent from viewer scoping —
  // anyone who can see this project page already has visibility).
  const projectDisputes = canViewDisputes
    ? await listDisputes(s.firmId, { projectId: id })
    : [];

  // Deposit protection — only fetched if firm is CaseTrust-registered AND
  // a protection row exists for this project.
  const [firmRow] = await db.select({ casetrust: firms.casetrustRegistered }).from(firms).where(eq(firms.id, s.firmId));
  const showDeposit = firmRow?.casetrust ?? false;
  const depositProtection = showDeposit
    ? await getDepositByProject(s.firmId, id)
    : null;
  const depositSchedule = depositProtection
    ? await listDepositSchedule(s.firmId, depositProtection.id)
    : [];

  // Project-scoped subcontractor data + per-assignment conflict detection.
  const projectAssignments = canViewSubs
    ? await listAssignments(s.firmId, { projectId: id })
    : [];
  const candidatesByTrade: Record<string, Awaited<ReturnType<typeof listByTrade>>> = {};
  if (canViewSubs && canAssignSubs) {
    const TRADES_ALL: Trade[] = [
      "carpentry","tiling","painting","electrical","plumbing",
      "ceiling_partition","glasswork","aircon_mep","general","specialist",
    ];
    await Promise.all(TRADES_ALL.map(async (t) => {
      candidatesByTrade[t] = await listByTrade(s.firmId, t, { preferredFirst: true });
    }));
  }
  const projectStart = project.startDate ?? null;
  const projectEnd = project.targetCompletionDate ?? null;
  const conflictsByAssignment: Record<string, string[]> = {};
  if (canViewSubs && projectStart && projectEnd) {
    for (const a of projectAssignments) {
      if (a.status !== "proposed" && a.status !== "engaged") continue;
      const startD = a.startDate ?? projectStart;
      const endD = a.endDate ?? projectEnd;
      const cs = await detectScheduleConflicts(s.firmId, a.subcontractorId, startD, endD, a.id);
      if (cs.length > 0) {
        conflictsByAssignment[a.id] = cs.map((c) => `${c.projectName ?? "Project"} (${c.startDate}→${c.endDate}, ${c.status})`);
      }
    }
  }
  const userOptions = firmUsers.map((u) => ({ id: u.id, name: u.name }));

  // Derived stats.
  const daysActive = project.startDate
    ? Math.max(0, Math.floor((Date.now() - new Date(project.startDate).getTime()) / (1000 * 60 * 60 * 24)))
    : null;
  const daysToTarget = project.targetCompletionDate
    ? Math.floor((new Date(project.targetCompletionDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;
  const milestonesComplete = milestones.filter((m) => m.status === "completed").length;
  const milestonesTotal = milestones.length;
  const overdueMilestones = milestones.filter((m) =>
    m.status !== "completed" && m.status !== "skipped" && m.targetDate
    && new Date(m.targetDate).getTime() < Date.now()).length;

  return (
    <div>
      <Link href="/dashboard/projects" className="mb-2 inline-block text-xs text-muted-foreground hover:text-foreground hover:underline">← Back to projects</Link>
      <PageHeader
        title={project.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{PHASE_LABELS[project.currentPhase]}</span>
            <StatusBadge status={project.status} />
            {client && <span className="text-muted-foreground">· {client.name}</span>}
            {project.propertyAddress && <span className="text-muted-foreground">· {project.propertyAddress}</span>}
          </span>
        }
      />

      {/* Tags */}
      <div className="mb-6">
        <EntityTagsDisplay entityType="project" entityId={id} currentTags={currentTags} availableTags={firmTags} />
      </div>

      {/* Phase progress strip */}
      <ContentCard className="mb-6">
        <ContentCardBody>
          <div className="mb-3 flex items-end justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Phase progression</div>
              <div className="mt-1 text-sm">{PHASE_LABELS[project.currentPhase]} · {phaseProgress(project.currentPhase)}% through lifecycle</div>
            </div>
            {project.statusOverrideReason && (
              <span className="inline-flex items-center gap-1 text-xs text-warning">
                <AlertTriangle className="h-3.5 w-3.5" />
                {project.statusOverrideReason}
              </span>
            )}
          </div>
          <PhaseStrip current={project.currentPhase} />
        </ContentCardBody>
      </ContentCard>

      {/* Stat cards */}
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Days active" value={daysActive ?? "—"} icon={Clock} hint={project.startDate ?? "No start date set"} />
        <StatCard
          label="Days to target"
          value={daysToTarget ?? "—"}
          icon={Target}
          hint={project.targetCompletionDate ?? "No target set"}
        />
        <StatCard
          label="Milestones"
          value={`${milestonesComplete}/${milestonesTotal}`}
          icon={CheckCircle2}
          hint={overdueMilestones > 0 ? `${overdueMilestones} overdue` : "on track"}
        />
        <StatCard
          label="Budget"
          value={project.budgetTotalCents > 0 ? centsToSgd(project.budgetTotalCents) : "—"}
          icon={Wallet}
          hint="tracked vs actual spend in Phase 3 reporting"
        />
      </div>

      {/* Two-column: left = team + phase transition, right = milestones + linked */}
      <div className="grid gap-6 md:grid-cols-3">
        <div className="space-y-6 md:col-span-1">
          <ContentCard>
            <ContentCardHeader title="Team" />
            <ContentCardBody>
              <dl className="space-y-2 text-sm">
                <KV k="Owner" v={owner?.name ?? <span className="text-muted-foreground">Unassigned</span>} />
                <KV k="Site supervisor" v={supervisor?.name ?? <span className="text-muted-foreground">—</span>} />
                <KV k="Start" v={project.startDate ?? <span className="text-muted-foreground">—</span>} />
                <KV k="Target" v={project.targetCompletionDate ?? <span className="text-muted-foreground">—</span>} />
                <KV k="Actual completion" v={project.actualCompletionDate ?? <span className="text-muted-foreground">—</span>} />
              </dl>
            </ContentCardBody>
          </ContentCard>

          <ContentCard>
            <ContentCardHeader title="Phase controls" subtitle="Transitions are recorded in the audit trail below." />
            <ContentCardBody>
              <PhaseTransitionPanel projectId={project.id} currentPhase={project.currentPhase as ProjectPhase} />
            </ContentCardBody>
          </ContentCard>

          {transitions.length > 0 && (
            <ContentCard>
              <ContentCardHeader title="Transition history" subtitle={`${transitions.length} recorded`} />
              <ContentCardBody>
                <ol className="space-y-3 text-sm">
                  {transitions.slice(0, 10).map((t) => (
                    <li key={t.id} className="border-l-2 border-primary/40 pl-3">
                      <div className="text-xs text-muted-foreground tabular-nums">{new Date(t.transitionedAt).toLocaleString()}</div>
                      <div>
                        {t.fromPhase ? PHASE_LABELS[t.fromPhase as ProjectPhase] : "(new)"} → <b>{PHASE_LABELS[t.toPhase as ProjectPhase]}</b>
                      </div>
                      <div className="text-xs text-muted-foreground">by {t.byUserName ?? "—"}</div>
                      {t.notes && <div className="mt-1 text-xs italic text-muted-foreground">&ldquo;{t.notes}&rdquo;</div>}
                    </li>
                  ))}
                </ol>
              </ContentCardBody>
            </ContentCard>
          )}
        </div>

        <div className="space-y-6 md:col-span-2">
          <ContentCard>
            <ContentCardHeader title="Milestones" subtitle={`${milestonesComplete} of ${milestonesTotal} complete`} />
            <ContentCardBody>
              <MilestonesPanel
                projectId={project.id}
                currentPhase={project.currentPhase as ProjectPhase}
                milestones={milestones.map((m) => ({
                  ...m,
                  createdAt: m.createdAt.toISOString(),
                  updatedAt: m.updatedAt.toISOString(),
                  signedOffAt: m.signedOffAt?.toISOString() ?? null,
                }))}
              />
            </ContentCardBody>
          </ContentCard>

          <ContentCard>
            <ContentCardHeader title="Property" subtitle="Structured classification" />
            <ContentCardBody>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${categoryBadgeClass(project.propertyCategory as PropertyCategory)}`}>
                  {categoryLabels[project.propertyCategory as PropertyCategory]}
                </span>
                {project.conservationStatus && (
                  <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs text-amber-900">Conservation</span>
                )}
                {project.strataManaged && (
                  <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs text-blue-900">Strata-managed</span>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-y-1 text-sm">
                {(project.propertyCategory as PropertyCategory) === "hdb" && (
                  <>
                    <dt className="text-xs text-muted-foreground">HDB scheme</dt>
                    <dd className="text-right">{hdbSubtypeLabels[project.hdbSubtype as HdbSubtype]}</dd>
                    <dt className="text-xs text-muted-foreground">Flat type</dt>
                    <dd className="text-right">{hdbRoomTypeLabels[project.hdbRoomType as HdbRoomType]}</dd>
                  </>
                )}
                <dt className="text-xs text-muted-foreground">Tenure</dt>
                <dd className="text-right">{tenureLabels[project.tenure as TenureType]}</dd>
                <dt className="text-xs text-muted-foreground">Floor area</dt>
                <dd className="text-right">{project.floorAreaSqft ? `${project.floorAreaSqft} sqft` : "—"}</dd>
                <dt className="text-xs text-muted-foreground">Year built</dt>
                <dd className="text-right">{project.yearBuilt ?? "—"}</dd>
                <dt className="text-xs text-muted-foreground">MOP status</dt>
                <dd className="text-right capitalize">{project.mopStatus.replace(/_/g, " ")}</dd>
              </dl>
              {Array.isArray(project.permitAdvisories) && project.permitAdvisories.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-amber-900">
                  {(project.permitAdvisories as Array<{ kind: string; message: string }>).map((a, idx) => (
                    <li key={idx} className="rounded border border-amber-200 bg-amber-50 px-2 py-1">{a.message}</li>
                  ))}
                </ul>
              )}
            </ContentCardBody>
          </ContentCard>

          {canViewPermits && (
            <ContentCard>
              <ContentCardHeader title="Permits" subtitle={`${projectPermits.length} permit${projectPermits.length === 1 ? "" : "s"}`} />
              <ContentCardBody>
                <PermitsPanel projectId={id} initialPermits={projectPermits} canCreate={canCreatePermit} />
              </ContentCardBody>
            </ContentCard>
          )}

          {canViewSubs && (
            <ContentCard>
              <ContentCardHeader title="Subcontractors" subtitle={`${projectAssignments.length} assignment${projectAssignments.length === 1 ? "" : "s"}`} />
              <ContentCardBody>
                <SubcontractorsPanel
                  projectId={id}
                  projectStartDate={projectStart}
                  projectEndDate={projectEnd}
                  assignments={projectAssignments}
                  candidatesByTrade={candidatesByTrade}
                  conflicts={conflictsByAssignment}
                  canAssign={canAssignSubs}
                  canApprove={canApproveSubs}
                />
              </ContentCardBody>
            </ContentCard>
          )}

          {canViewDisputes && (
            <ProjectDisputesSection
              projectId={id}
              clientId={project.clientId}
              disputes={projectDisputes}
              canRaise={canRaiseDispute}
            />
          )}

          {showDeposit && depositProtection && (
            <DepositProtectionCard
              data={{
                protection: {
                  id: depositProtection.id,
                  protectionStatus: depositProtection.protectionStatus,
                  totalDepositCents: depositProtection.totalDepositCents,
                  releasedCents: depositProtection.releasedCents,
                  forfeitedCents: depositProtection.forfeitedCents,
                  escrowProvider: depositProtection.escrowProvider,
                  escrowReference: depositProtection.escrowReference,
                },
                schedule: depositSchedule,
                canRelease: canReleaseDeposit,
              }}
            />
          )}

          {/* Linked quotes / contracts / invoices */}
          {(quotes.length > 0 || contracts.length > 0 || invoices.length > 0) && (
            <ContentCard>
              <ContentCardHeader title="Linked records" subtitle="Quotes · contracts · invoices tied to this project" />
              <ContentCardBody padded={false}>
                {quotes.length > 0 && (
                  <LinkedSection title="Quotes">
                    <Table>
                      <TableHeader><TableRow><TableHead>Version</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {quotes.map((q) => (
                          <TableRow key={q.id}>
                            <TableCell><Link href={`/dashboard/quotes/${q.id}` as never} className="text-primary hover:underline">v{q.version}</Link></TableCell>
                            <TableCell>{q.status}</TableCell>
                            <TableCell className="text-right font-mono tabular-nums">{centsToSgd(q.totalCents)}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{new Date(q.createdAt).toLocaleDateString()}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </LinkedSection>
                )}
                {contracts.length > 0 && (
                  <LinkedSection title="Contracts">
                    <Table>
                      <TableHeader><TableRow><TableHead>Template</TableHead><TableHead>Status</TableHead><TableHead>Signed at</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {contracts.map((c) => (
                          <TableRow key={c.id}>
                            <TableCell><Link href={`/dashboard/contracts/${c.id}` as never} className="text-primary hover:underline">{c.templateVersion}</Link></TableCell>
                            <TableCell>{c.status}</TableCell>
                            <TableCell className="text-xs">{c.signedAt ? new Date(c.signedAt).toLocaleString() : "—"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </LinkedSection>
                )}
                {invoices.length > 0 && (
                  <LinkedSection title="Invoices">
                    <Table>
                      <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {invoices.map((i) => (
                          <TableRow key={i.id}>
                            <TableCell className="font-mono text-xs">{i.invoiceNumber}</TableCell>
                            <TableCell>{i.type}</TableCell>
                            <TableCell>{i.status}</TableCell>
                            <TableCell className="text-right font-mono tabular-nums">{centsToSgd(i.totalCents)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </LinkedSection>
                )}
              </ContentCardBody>
            </ContentCard>
          )}

          <ContentCard>
            <ContentCardHeader title="Daily logs" subtitle={`${dailyLogs.length} entr${dailyLogs.length === 1 ? "y" : "ies"}`} />
            <ContentCardBody>
              <DailyLogsPanel projectId={id} initialLogs={dailyLogs} />
            </ContentCardBody>
          </ContentCard>

          <ContentCard>
            <ContentCardHeader title="Tasks" subtitle={`${tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length} open`} />
            <ContentCardBody>
              <TasksPanel entityType="project" entityId={id} initialTasks={tasks} users={userOptions} />
            </ContentCardBody>
          </ContentCard>

          <ContentCard>
            <ContentCardHeader title="Notes" subtitle={`${notes.length} note${notes.length === 1 ? "" : "s"}`} />
            <ContentCardBody>
              <NotesPanel entityType="project" entityId={id} currentUserId={s.userId} initialNotes={notes} />
            </ContentCardBody>
          </ContentCard>

          {events.length > 0 && (
            <ContentCard>
              <ContentCardHeader title="Activity" subtitle="Latest events" />
              <ContentCardBody>
                <ul className="space-y-2 text-sm">
                  {events.slice(0, 15).map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0 last:pb-0">
                      <span className="font-medium">{e.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{new Date(e.occurredAt).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              </ContentCardBody>
            </ContentCard>
          )}
        </div>
      </div>
    </div>
  );
}

