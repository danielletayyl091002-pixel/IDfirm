import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { getProjectWithRelations } from "@/lib/db/queries/projects";
import { PHASE_LABELS, type ProjectPhase } from "@/lib/project-execution/phases";
import { PageHeader } from "@/components/layout/page-header";
import { EntityTagsDisplay } from "@/components/tags/entity-tags-display";
import { listTagsForEntity, listFirmTags } from "@/lib/db/queries/tags";
import { hasPermission } from "@/lib/auth/permissions";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { StatusBadge } from "./parts";
import { ProjectTabBar, type ProjectTabKey } from "./_shared";
import { OverviewTab } from "./tabs/overview";
import { MilestonesTab } from "./tabs/milestones";
import { PermitsTab } from "./tabs/permits";
import { SubcontractorsTab } from "./tabs/subcontractors";
import { DisputesTab } from "./tabs/disputes";
import { LinkedTab } from "./tabs/linked";
import { DailyLogsTab } from "./tabs/daily-logs";
import { NotesTab } from "./tabs/notes";
import { TasksTab } from "./tabs/tasks";
import { ActivityTab } from "./tabs/activity";
import { JobCostingTab } from "./tabs/job-costing";
import { DocumentsTab } from "./tabs/documents";
import { DLPDefectsTab } from "./tabs/dlp-defects";
import { TouchpointsTab } from "./tabs/touchpoints";
import { MaintenanceTab } from "./tabs/maintenance";

const ALL_TABS: ProjectTabKey[] = [
  "overview","milestones","permits","subcontractors","disputes",
  "linked","documents","job-costing","daily-logs",
  "dlp-defects","touchpoints","maintenance",
  "notes","tasks","activity",
];
const TAB_LABELS: Record<ProjectTabKey, string> = {
  overview: "Overview", milestones: "Milestones", permits: "Permits", subcontractors: "Subcontractors",
  disputes: "Disputes", linked: "Linked", documents: "Documents", "job-costing": "Job costing",
  "daily-logs": "Daily logs",
  "dlp-defects": "DLP & defects",
  touchpoints: "Touchpoints",
  maintenance: "Maintenance",
  notes: "Notes", tasks: "Tasks", activity: "Activity",
};

export default async function ProjectDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; folder_id?: string }>;
}) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const { tab: tabParam, folder_id: folderIdParam } = await searchParams;
  const data = await getProjectWithRelations(s.firmId, id);
  if (!data) notFound();

  const { project, client, owner, supervisor, milestones, transitions, quotes, contracts, invoices, events } = data;

  const [currentTags, firmTags, sessionForPerms] = await Promise.all([
    listTagsForEntity(s.firmId, "project", id),
    listFirmTags(s.firmId),
    sessionWithRole().catch(() => null),
  ]);
  const can = (p: Parameters<typeof hasPermission>[1], opts?: Parameters<typeof hasPermission>[2]) =>
    sessionForPerms ? hasPermission(sessionForPerms, p, opts) : false;
  const canViewPermits = can("PERMIT_VIEW");
  const canViewSubs = can("SUBCONTRACTOR_VIEW");
  const canViewDisputes = can("DISPUTE_VIEW");
  const canViewJobCosting = can("FINANCIALS_FULL_ACCESS")
    || can("FINANCIALS_OWN_PROJECTS", { ownerId: project.ownerUserId ?? undefined });
  const canManageFolders = can("DOCUMENT_FOLDER_MANAGE");
  const canViewDlpDefects = can("DLP_MANAGE") || can("DEFECT_MANAGE") || can("DEFECT_RAISE");
  // Project-scoped touchpoint manage: include supervisorId so site
  // supervisors of this project pass the supervisor_if_assigned gate
  // (slice multi-role-audit / SS-C2).
  const projectScopeCtx = {
    ownerId: project.ownerUserId ?? undefined,
    supervisorId: project.siteSupervisorUserId ?? undefined,
  };
  const canManageTouchpoints = can("TOUCHPOINT_MANAGE", projectScopeCtx);
  const canViewTouchpoints = can("TOUCHPOINT_VIEW") || canManageTouchpoints;
  const canViewMaintenance = can("MAINTENANCE_CONTRACT_MANAGE");
  const tabPerms: Record<ProjectTabKey, boolean> = {
    overview: true, milestones: true, linked: true, documents: true, "daily-logs": true,
    notes: true, tasks: true, activity: true,
    permits: canViewPermits, subcontractors: canViewSubs, disputes: canViewDisputes,
    "job-costing": canViewJobCosting,
    "dlp-defects": canViewDlpDefects,
    touchpoints: canViewTouchpoints,
    maintenance: canViewMaintenance,
  };
  const visibleTabs = ALL_TABS.filter((k) => tabPerms[k]).map((k) => ({ key: k, label: TAB_LABELS[k] }));
  const requested = (ALL_TABS as string[]).includes(tabParam ?? "") ? (tabParam as ProjectTabKey) : "overview";
  const activeTab: ProjectTabKey = tabPerms[requested] ? requested : "overview";

  return (
    <div>
      <Link href="/dashboard/projects" className="mb-2 inline-block text-xs text-muted-foreground hover:text-foreground hover:underline">← Back to projects</Link>
      <PageHeader
        title={project.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{PHASE_LABELS[project.currentPhase as ProjectPhase]}</span>
            <StatusBadge status={project.status} />
            {client && <span className="text-muted-foreground">· {client.name}</span>}
            {project.propertyAddress && <span className="text-muted-foreground">· {project.propertyAddress}</span>}
          </span>
        }
      />

      <div className="mb-4">
        <EntityTagsDisplay entityType="project" entityId={id} currentTags={currentTags} availableTags={firmTags} />
      </div>

      <div className="mb-6">
        <ProjectTabBar activeTab={activeTab} visibleTabs={visibleTabs} />
      </div>

      {activeTab === "overview" && <OverviewTab firmId={s.firmId} projectId={id} project={project} owner={owner} supervisor={supervisor} transitions={transitions} milestones={milestones} canReleaseDeposit={can("DEPOSIT_RELEASE")} />}
      {activeTab === "milestones" && <MilestonesTab projectId={project.id} currentPhase={project.currentPhase as ProjectPhase} milestones={milestones} />}
      {activeTab === "permits" && canViewPermits && <PermitsTab firmId={s.firmId} projectId={id} canCreate={can("PERMIT_CREATE")} />}
      {activeTab === "subcontractors" && canViewSubs && <SubcontractorsTab firmId={s.firmId} projectId={id} projectStart={project.startDate ?? null} projectEnd={project.targetCompletionDate ?? null} canAssign={can("SUBCONTRACTOR_ASSIGN", { ownerId: project.ownerUserId ?? undefined })} canApprove={can("SUBCONTRACTOR_APPROVE_ASSIGNMENT")} />}
      {activeTab === "disputes" && canViewDisputes && <DisputesTab firmId={s.firmId} projectId={id} clientId={project.clientId} canRaise={can("DISPUTE_RAISE")} />}
      {activeTab === "linked" && <LinkedTab quotes={quotes} contracts={contracts} invoices={invoices} />}
      {activeTab === "documents" && <DocumentsTab firmId={s.firmId} projectId={id} canManageFolders={canManageFolders} folderId={folderIdParam ?? null} />}
      {activeTab === "job-costing" && canViewJobCosting && <JobCostingTab firmId={s.firmId} projectId={id} />}
      {activeTab === "daily-logs" && <DailyLogsTab firmId={s.firmId} projectId={id} />}
      {activeTab === "dlp-defects" && canViewDlpDefects && (
        <DLPDefectsTab
          firmId={s.firmId}
          projectId={id}
          projectName={project.name}
          canCloseDLP={can("DLP_CLOSE")}
          canCloseDefect={can("DEFECT_CLOSE")}
          canUpdateStatus={can("DEFECT_MANAGE")}
        />
      )}
      {activeTab === "touchpoints" && canViewTouchpoints && (
        <TouchpointsTab firmId={s.firmId} projectId={id} clientId={project.clientId} canManage={canManageTouchpoints} />
      )}
      {activeTab === "maintenance" && canViewMaintenance && (
        <MaintenanceTab firmId={s.firmId} projectId={id} clientId={project.clientId} canManage={can("MAINTENANCE_CONTRACT_MANAGE")} />
      )}
      {activeTab === "notes" && <NotesTab firmId={s.firmId} projectId={id} currentUserId={s.userId} />}
      {activeTab === "tasks" && <TasksTab firmId={s.firmId} projectId={id} />}
      {activeTab === "activity" && <ActivityTab events={events} />}
    </div>
  );
}
