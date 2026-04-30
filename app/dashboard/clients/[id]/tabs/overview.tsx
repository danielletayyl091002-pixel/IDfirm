import Link from "next/link";
import { Wallet, FolderKanban, Clock, Sparkles, AlertTriangle, ClipboardList, Crown, Bell } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { StatCard } from "@/components/layout/stat-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LinkedEntitiesPanel } from "@/components/linked-entities/linked-panel";
import { centsToSgd } from "@/lib/utils";
import { PHASE_LABELS } from "@/lib/project-execution/phases";
import { TierPill } from "../../_parts/tier-pill";
import { TierOverrideToggle } from "../_dialogs/tier-override";
import type { ClientTier } from "@/lib/db/schema";

type Project = {
  id: string;
  name: string;
  status: string;
  currentPhase: string;
  targetCompletionDate: string | null;
};

type Invoice = {
  id: string;
  invoiceNumber: string | null;
  type: string;
  status: string;
  totalCents: number;
};

type ClientRow = {
  id: string;
  name: string;
  tier: ClientTier;
  tierOverride: boolean;
  responseSlaHours: number;
  lastEngagedAt: Date | string | null;
  nextTouchpointDueAt: Date | string | null;
};

export function OverviewTab(props: {
  client: ClientRow;
  metrics: { lifetimeValueCents: number; activeProjectCount: number; totalProjectCount: number; daysSinceLastInteraction: number | null; inDefectPeriodCount: number; upsellCandidate: boolean } | null;
  projects: Project[];
  quotes: Array<{ id: string }>;
  contracts: Array<{ id: string }>;
  invoices: Invoice[];
  comms: Array<{ id: string }>;
  canTierOverride: boolean;
}) {
  const { client, metrics, projects, quotes, contracts, invoices, comms, canTierOverride } = props;

  const paidCents = invoices.filter((i) => i.status === "paid").reduce((sum, i) => sum + i.totalCents, 0);
  const outstandingCents = invoices.filter((i) => i.status !== "paid").reduce((sum, i) => sum + i.totalCents, 0);
  const lastEng = client.lastEngagedAt ? new Date(client.lastEngagedAt) : null;
  const nextTp = client.nextTouchpointDueAt ? new Date(client.nextTouchpointDueAt) : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <ContentCard className="md:col-span-1">
          <ContentCardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-600 dark:text-amber-400" /> Tier
              </span>
            }
            subtitle={client.tierOverride ? "Manually overridden" : "Auto-calculated from lifetime value & projects"}
          />
          <ContentCardBody>
            <div className="mb-3 flex items-center gap-2">
              <TierPill tier={client.tier} />
              {client.tierOverride && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                  override
                </span>
              )}
            </div>
            <dl className="space-y-1 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-xs text-muted-foreground">Response SLA</dt>
                <dd className="tabular-nums">{client.responseSlaHours}h</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-muted-foreground">Last engaged</dt>
                <dd className="text-xs">{lastEng ? lastEng.toLocaleDateString() : "—"}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-muted-foreground">Next touchpoint</dt>
                <dd className="inline-flex items-center gap-1 text-xs">
                  {nextTp ? (
                    <>
                      <Bell className="h-3 w-3 text-amber-500" />
                      {nextTp.toLocaleDateString()}
                    </>
                  ) : "—"}
                </dd>
              </div>
            </dl>
            {canTierOverride && (
              <div className="mt-4 border-t pt-3">
                <TierOverrideToggle clientId={client.id} tier={client.tier} tierOverride={client.tierOverride} />
              </div>
            )}
          </ContentCardBody>
        </ContentCard>

        <div className="grid grid-cols-2 gap-4 md:col-span-2 md:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Lifetime value" value={metrics ? centsToSgd(metrics.lifetimeValueCents) : "—"} icon={Wallet} hint="paid invoices" />
          <StatCard label="Active projects" value={metrics?.activeProjectCount ?? 0} icon={FolderKanban} hint={`${metrics?.totalProjectCount ?? 0} total`} />
          <StatCard label="Days since last" value={metrics?.daysSinceLastInteraction ?? "—"} icon={Clock} hint="comms or portal" />
          <StatCard label="Defect period" value={metrics?.inDefectPeriodCount ?? 0} icon={AlertTriangle} hint="projects in warranty" />
        </div>
      </div>

      <ContentCard>
        <ContentCardHeader title="Linked records" subtitle="Everything tied to this client" />
        <ContentCardBody>
          <LinkedEntitiesPanel
            rows={[
              { label: "Projects", count: projects.length, href: `/dashboard/projects?q=${encodeURIComponent(client.name)}`,
                subCounts: [
                  { label: "active", count: projects.filter((p) => p.status === "active").length },
                  { label: "completed", count: projects.filter((p) => p.status === "completed").length },
                ],
              },
              { label: "Quotes", count: quotes.length, href: `/dashboard/quotes?q=${encodeURIComponent(client.name)}` },
              { label: "Contracts", count: contracts.length, href: "#" },
              { label: "Invoices", count: invoices.length, totalCents: paidCents, href: "#",
                subCounts: [
                  { label: "paid", count: invoices.filter((i) => i.status === "paid").length },
                  { label: "outstanding", count: invoices.filter((i) => i.status !== "paid").length },
                ],
              },
              { label: "Comms", count: comms.length, href: `/dashboard/comms?q=${encodeURIComponent(client.name)}` },
            ]}
          />
        </ContentCardBody>
      </ContentCard>

      <div className="grid gap-6 md:grid-cols-2">
        <ContentCard>
          <ContentCardHeader title="Projects" subtitle={`${projects.length} total · ${metrics?.activeProjectCount ?? 0} active`} />
          <ContentCardBody padded={false}>
            {projects.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No projects yet.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Project</TableHead><TableHead>Phase</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Target</TableHead></TableRow></TableHeader>
                <TableBody>
                  {projects.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell><Link href={`/dashboard/projects/${p.id}` as never} className="text-primary hover:underline">{p.name}</Link></TableCell>
                      <TableCell className="text-xs">{PHASE_LABELS[p.currentPhase as keyof typeof PHASE_LABELS]}</TableCell>
                      <TableCell className="text-xs capitalize">{p.status.replace("_", " ")}</TableCell>
                      <TableCell className="text-right text-xs tabular-nums">{p.targetCompletionDate ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </ContentCardBody>
        </ContentCard>
        <ContentCard>
          <ContentCardHeader
            title="Invoices"
            subtitle={
              outstandingCents > 0
                ? `${centsToSgd(paidCents)} paid · ${centsToSgd(outstandingCents)} outstanding`
                : `${centsToSgd(paidCents)} paid`
            }
          />
          <ContentCardBody padded={false} className="max-h-96 overflow-y-auto">
            {invoices.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No invoices.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                <TableBody>
                  {invoices.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell className="font-mono text-xs">{i.invoiceNumber}</TableCell>
                      <TableCell className="text-xs">{i.type}</TableCell>
                      <TableCell className="text-xs">{i.status}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{centsToSgd(i.totalCents)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </ContentCardBody>
        </ContentCard>
      </div>

      <ContentCard>
        <ContentCardHeader title="Activity hint" subtitle="Recent activity is on the Activity tab" />
        <ContentCardBody>
          <p className="text-sm text-muted-foreground">
            <ClipboardList className="mr-1 inline h-3.5 w-3.5" />
            Switch to the Activity tab for the full event log, or Comms for recent client messages.
          </p>
          {metrics?.upsellCandidate && (
            <div className="mt-3 inline-flex items-center gap-1 rounded-full bg-accent/25 px-3 py-1 text-xs text-accent-foreground">
              <Sparkles className="h-3 w-3" /> Upsell candidate — see the Upsell tab.
            </div>
          )}
        </ContentCardBody>
      </ContentCard>
    </div>
  );
}
