import Link from "next/link";
import { Clock, Target, Wallet, CheckCircle2, AlertTriangle, Shield } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { StatCard } from "@/components/layout/stat-card";
import { centsToSgd } from "@/lib/utils";
import { PHASE_LABELS, phaseProgress, type ProjectPhase } from "@/lib/project-execution/phases";
import { KV, PhaseStrip } from "../parts";
import { PhaseTransitionPanel } from "../phase-panel";
import { DepositProtectionCard } from "../_overview/deposit-protection-card";
import {
  categoryLabels, hdbSubtypeLabels, hdbRoomTypeLabels, tenureLabels, categoryBadgeClass,
} from "@/lib/property/classification";
import type { PropertyCategory, HdbSubtype, HdbRoomType, TenureType } from "@/lib/db/schema";
import { getByProject as getDepositByProject, listSchedule as listDepositSchedule } from "@/lib/db/queries/deposit-protection";
import { db } from "@/lib/db/client";
import { firms, clients } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { getDLPForProject } from "@/lib/clients/dlp";
import { TierPill } from "@/app/dashboard/clients/_parts/tier-pill";

type Project = {
  id: string;
  clientId: string;
  currentPhase: string;
  status: "active" | "on_hold" | "completed" | "cancelled";
  startDate: string | null;
  targetCompletionDate: string | null;
  actualCompletionDate: string | null;
  budgetTotalCents: number;
  statusOverrideReason: string | null;
  ownerUserId: string | null;
  propertyCategory: string;
  hdbSubtype: string | null;
  hdbRoomType: string | null;
  floorAreaSqft: number | null;
  yearBuilt: number | null;
  tenure: string;
  mopStatus: string;
  conservationStatus: boolean;
  strataManaged: boolean;
  permitAdvisories: unknown;
};

type Milestone = { status: string; targetDate: string | null };

export async function OverviewTab(props: {
  firmId: string;
  projectId: string;
  project: Project;
  owner: { name: string } | null;
  supervisor: { name: string } | null;
  transitions: Array<{
    id: string; fromPhase: string | null; toPhase: string;
    transitionedAt: Date; byUserName: string | null; notes: string | null;
  }>;
  milestones: Milestone[];
  canReleaseDeposit: boolean;
}) {
  const { firmId, projectId, project, owner, supervisor, transitions, milestones, canReleaseDeposit } = props;

  // Stat derivations.
  const daysActive = project.startDate
    ? Math.max(0, Math.floor((Date.now() - new Date(project.startDate).getTime()) / 86_400_000))
    : null;
  const daysToTarget = project.targetCompletionDate
    ? Math.floor((new Date(project.targetCompletionDate).getTime() - Date.now()) / 86_400_000)
    : null;
  const milestonesComplete = milestones.filter((m) => m.status === "completed").length;
  const milestonesTotal = milestones.length;
  const overdueMilestones = milestones.filter((m) =>
    m.status !== "completed" && m.status !== "skipped" && m.targetDate
    && new Date(m.targetDate).getTime() < Date.now()).length;

  // Deposit protection — only fetch if firm is CaseTrust-registered.
  const [firmRow] = await db.select({ casetrust: firms.casetrustRegistered }).from(firms).where(eq(firms.id, firmId));
  const showDeposit = firmRow?.casetrust ?? false;
  const depositProtection = showDeposit ? await getDepositByProject(firmId, projectId) : null;
  const depositSchedule = depositProtection ? await listDepositSchedule(firmId, depositProtection.id) : [];

  // Client tier + DLP countdown.
  const [clientRow] = project.clientId
    ? await db.select({ id: clients.id, name: clients.name, tier: clients.tier })
        .from(clients).where(and(eq(clients.firmId, firmId), eq(clients.id, project.clientId)))
    : [];
  const dlp = await getDLPForProject(firmId, projectId);
  const dlpDaysRemaining = dlp ? Math.round((new Date(dlp.endDate + "T00:00:00Z").getTime() - Date.now()) / 86400000) : null;
  const handoverPhases: ProjectPhase[] = ["handover", "defect_liability", "closed"];
  const showDlpCard = dlp && handoverPhases.includes(project.currentPhase as ProjectPhase);

  return (
    <div className="space-y-6">
      <ContentCard>
        <ContentCardBody>
          <div className="mb-3 flex items-end justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Phase progression</div>
              <div className="mt-1 text-sm">
                {PHASE_LABELS[project.currentPhase as ProjectPhase]} · {phaseProgress(project.currentPhase as ProjectPhase)}% through lifecycle
              </div>
            </div>
            {project.statusOverrideReason && (
              <span className="inline-flex items-center gap-1 text-xs text-warning">
                <AlertTriangle className="h-3.5 w-3.5" />
                {project.statusOverrideReason}
              </span>
            )}
          </div>
          <PhaseStrip current={project.currentPhase as ProjectPhase} />
        </ContentCardBody>
      </ContentCard>

      {(clientRow || showDlpCard) && (
        <div className="grid gap-4 md:grid-cols-2">
          {clientRow && (
            <ContentCard>
              <ContentCardBody>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Client</div>
                    <div className="mt-0.5 inline-flex items-center gap-2">
                      <Link href={`/dashboard/clients/${clientRow.id}` as never} className="text-sm font-medium text-primary hover:underline">
                        {clientRow.name}
                      </Link>
                      <TierPill tier={clientRow.tier} />
                    </div>
                  </div>
                </div>
              </ContentCardBody>
            </ContentCard>
          )}
          {showDlpCard && dlp && (
            <ContentCard>
              <ContentCardBody>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      <Shield className="h-3.5 w-3.5" /> DLP
                    </div>
                    <div className="mt-0.5 text-sm">
                      {dlp.status === "closed"
                        ? <span className="text-muted-foreground">Closed</span>
                        : dlpDaysRemaining != null && dlpDaysRemaining >= 0
                          ? <>DLP active for <b>{dlpDaysRemaining}</b> more day{dlpDaysRemaining === 1 ? "" : "s"}</>
                          : <span className="text-destructive">Expired</span>}
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">{dlp.startDate} → {dlp.endDate}</div>
                  </div>
                  <Link
                    href={`/dashboard/projects/${project.id}?tab=dlp-defects` as never}
                    className="rounded-md border px-3 py-1.5 text-xs hover:bg-muted"
                  >
                    DLP & defects →
                  </Link>
                </div>
              </ContentCardBody>
            </ContentCard>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Days active" value={daysActive ?? "—"} icon={Clock} hint={project.startDate ?? "No start date set"} />
        <StatCard label="Days to target" value={daysToTarget ?? "—"} icon={Target} hint={project.targetCompletionDate ?? "No target set"} />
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
        </div>
      </div>
    </div>
  );
}
