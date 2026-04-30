import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Wallet, FolderKanban, Clock, Sparkles, AlertTriangle, ClipboardList } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { getClientWithRelations } from "@/lib/db/queries/clients";
import { listForEntity as listNotesForEntity } from "@/lib/db/queries/notes";
import { listForEntity as listTasksForEntity } from "@/lib/db/queries/tasks";
import { listTagsForEntity, listFirmTags } from "@/lib/db/queries/tags";
import { listFirmUsersBasic } from "@/lib/db/queries/projects";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { StatCard } from "@/components/layout/stat-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EntityTagsDisplay } from "@/components/tags/entity-tags-display";
import { NotesPanel } from "@/components/notes/notes-panel";
import { TasksPanel } from "@/components/tasks/tasks-panel";
import { LinkedEntitiesPanel } from "@/components/linked-entities/linked-panel";
import { centsToSgd } from "@/lib/utils";
import { PHASE_LABELS } from "@/lib/project-execution/phases";
import { TierPill } from "../_parts/tier-pill";

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const data = await getClientWithRelations(s.firmId, id);
  if (!data) notFound();

  const { client, metrics, projects, quotes, contracts, invoices, comms, events } = data;

  const [notes, tasks, currentTags, firmTags, users] = await Promise.all([
    listNotesForEntity(s.firmId, "client", id),
    listTasksForEntity(s.firmId, "client", id),
    listTagsForEntity(s.firmId, "client", id),
    listFirmTags(s.firmId),
    listFirmUsersBasic(s.firmId),
  ]);
  const userOptions = users.map((u) => ({ id: u.id, name: u.name }));

  const paidInvoicesCents = invoices.filter((i) => i.status === "paid").reduce((sum, i) => sum + i.totalCents, 0);
  const outstandingInvoicesCents = invoices.filter((i) => i.status !== "paid").reduce((sum, i) => sum + i.totalCents, 0);

  return (
    <div>
      <Link href="/dashboard/clients" className="mb-2 inline-block text-xs text-muted-foreground hover:text-foreground hover:underline">← All clients</Link>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            {client.name}
            <TierPill tier={client.tier} />
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {client.email && <span>{client.email}</span>}
            {client.phone && <span className="text-muted-foreground">· {client.phone}</span>}
            {client.address && <span className="text-muted-foreground">· {client.address}</span>}
            {metrics?.upsellCandidate && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent/25 px-2 py-0.5 text-[10px] font-medium text-accent-foreground">
                <Sparkles className="h-2.5 w-2.5" />upsell candidate
              </span>
            )}
          </span>
        }
      />

      <div className="mb-6">
        <EntityTagsDisplay entityType="client" entityId={id} currentTags={currentTags} availableTags={firmTags} />
      </div>

      {/* Metric cards */}
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          label="Lifetime value"
          value={metrics ? centsToSgd(metrics.lifetimeValueCents) : "—"}
          icon={Wallet}
          hint="paid invoices"
        />
        <StatCard
          label="Active projects"
          value={metrics?.activeProjectCount ?? 0}
          icon={FolderKanban}
          hint={`${metrics?.totalProjectCount ?? 0} total`}
        />
        <StatCard
          label="Days since last"
          value={metrics?.daysSinceLastInteraction ?? "—"}
          icon={Clock}
          hint="comms or portal"
        />
        <StatCard
          label="Defect period"
          value={metrics?.inDefectPeriodCount ?? 0}
          icon={AlertTriangle}
          hint="projects in warranty"
        />
      </div>

      {/* Linked entities overview */}
      <ContentCard className="mb-6">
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
              { label: "Quotes", count: quotes.length, href: `/dashboard/quotes?q=${encodeURIComponent(client.name)}`,
                subCounts: [
                  { label: "accepted", count: quotes.filter((q) => q.status === "accepted").length },
                  { label: "sent", count: quotes.filter((q) => q.status === "sent").length },
                ],
              },
              { label: "Contracts", count: contracts.length, href: "#contracts-below" },
              { label: "Invoices", count: invoices.length, totalCents: paidInvoicesCents, href: "#invoices-below",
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

      {/* Projects + Invoices side-by-side */}
      <div className="mb-6 grid gap-6 md:grid-cols-2">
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
              outstandingInvoicesCents > 0
                ? `${centsToSgd(paidInvoicesCents)} paid · ${centsToSgd(outstandingInvoicesCents)} outstanding`
                : `${centsToSgd(paidInvoicesCents)} paid`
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

      {/* Tasks + Notes */}
      <div className="grid gap-6 md:grid-cols-2">
        <ContentCard>
          <ContentCardHeader title="Tasks" subtitle={`${tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length} open`} />
          <ContentCardBody>
            <TasksPanel entityType="client" entityId={id} initialTasks={tasks} users={userOptions} />
          </ContentCardBody>
        </ContentCard>
        <ContentCard>
          <ContentCardHeader title="Notes" subtitle={`${notes.length} note${notes.length === 1 ? "" : "s"}`} />
          <ContentCardBody>
            <NotesPanel entityType="client" entityId={id} currentUserId={s.userId} initialNotes={notes} />
          </ContentCardBody>
        </ContentCard>
      </div>

      {/* Activity */}
      {events.length > 0 && (
        <ContentCard className="mt-6">
          <ContentCardHeader title="Activity" subtitle="Events across this client's projects" />
          <ContentCardBody>
            <ul className="space-y-2 text-sm">
              {events.slice(0, 20).map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 border-b pb-2 last:border-0 last:pb-0">
                  <span className="inline-flex items-center gap-2"><ClipboardList className="h-3.5 w-3.5 text-muted-foreground" />{e.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{new Date(e.occurredAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          </ContentCardBody>
        </ContentCard>
      )}
    </div>
  );
}
