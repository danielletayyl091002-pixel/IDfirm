import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TrendingUp, Wallet, Truck, Gauge } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { getVendorWithRelations } from "@/lib/db/queries/vendor-360";
import { listForEntity as listNotesForEntity } from "@/lib/db/queries/notes";
import { listForEntity as listTasksForEntity } from "@/lib/db/queries/tasks";
import { listTagsForEntity, listFirmTags } from "@/lib/db/queries/tags";
import { listFirmUsersBasic } from "@/lib/db/queries/projects";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { StatCard } from "@/components/layout/stat-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NotesPanel } from "@/components/notes/notes-panel";
import { TasksPanel } from "@/components/tasks/tasks-panel";
import { EntityTagsDisplay } from "@/components/tags/entity-tags-display";
import { LinkedEntitiesPanel } from "@/components/linked-entities/linked-panel";
import { centsToSgd } from "@/lib/utils";

export default async function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const data = await getVendorWithRelations(s.firmId, id);
  if (!data) notFound();

  const { vendor, metrics, pos, invs, docs, events } = data;

  const [notes, tasks, currentTags, firmTags, users] = await Promise.all([
    listNotesForEntity(s.firmId, "vendor", id),
    listTasksForEntity(s.firmId, "vendor", id),
    listTagsForEntity(s.firmId, "vendor", id),
    listFirmTags(s.firmId),
    listFirmUsersBasic(s.firmId),
  ]);
  const userOptions = users.map((u) => ({ id: u.id, name: u.name }));

  const reliabilityLabel = metrics?.reliabilityScoreBps == null
    ? "—"
    : `${(metrics.reliabilityScoreBps / 100).toFixed(1)}%`;
  const onTimeLabel = metrics?.onTimeRateBps == null
    ? "—"
    : `${(metrics.onTimeRateBps / 100).toFixed(0)}%`;

  return (
    <div>
      <Link href="/dashboard/procurement/vendors" className="mb-2 inline-block text-xs text-muted-foreground hover:text-foreground hover:underline">← All vendors</Link>
      <PageHeader
        title={vendor.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {vendor.uen && <span>UEN <code className="rounded bg-muted px-1 py-0.5 text-xs">{vendor.uen}</code></span>}
            {vendor.gstRegistered && <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">GST-registered</span>}
            <span className="text-muted-foreground">· Payment terms {vendor.paymentTermsDays}d</span>
          </span>
        }
      />

      <div className="mb-6">
        <EntityTagsDisplay entityType="vendor" entityId={id} currentTags={currentTags} availableTags={firmTags} />
      </div>

      {/* Metric cards */}
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Reliability" value={reliabilityLabel} icon={Gauge} hint="composite score" />
        <StatCard label="On-time rate" value={onTimeLabel} icon={Truck}
          hint={metrics?.avgDeliveryDays ? `avg ${Number(metrics.avgDeliveryDays).toFixed(1)}d vs expected` : "no delivery data"} />
        <StatCard label="YTD spend" value={metrics ? centsToSgd(metrics.ytdSpendCents) : "—"} icon={Wallet}
          hint={metrics ? `${centsToSgd(metrics.totalSpendCents)} all-time` : undefined} />
        <StatCard label="Active POs" value={metrics?.activePoCount ?? 0} icon={TrendingUp}
          hint={`${metrics?.totalPoCount ?? 0} total orders`} />
      </div>

      {/* Linked records overview */}
      <ContentCard className="mb-6">
        <ContentCardHeader title="Linked records" subtitle="Orders · invoices · documents tied to this vendor" />
        <ContentCardBody>
          <LinkedEntitiesPanel
            rows={[
              { label: "Purchase orders", count: pos.length, href: "#pos-below",
                subCounts: [
                  { label: "active", count: pos.filter((p) => ["sent", "acknowledged", "partial"].includes(p.status)).length },
                  { label: "fulfilled", count: pos.filter((p) => p.status === "fulfilled").length },
                ],
              },
              { label: "Supplier invoices", count: invs.length, href: "#invs-below",
                subCounts: [
                  { label: "paid", count: invs.filter((i) => i.status === "paid").length },
                  { label: "to match", count: invs.filter((i) => ["received", "matching"].includes(i.status)).length },
                ],
              },
              { label: "Documents", count: docs.length, href: "#docs-below" },
            ]}
          />
        </ContentCardBody>
      </ContentCard>

      <div className="grid gap-6 md:grid-cols-2">
        <ContentCard>
          <ContentCardHeader title="Contact" />
          <ContentCardBody>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Email</dt><dd>{vendor.contactEmail ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Bank account</dt><dd className="font-mono text-xs">{vendor.bankAccount ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Xero contact</dt><dd className="font-mono text-xs">{vendor.xeroContactId ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Added</dt><dd className="text-xs text-muted-foreground tabular-nums">{new Date(vendor.createdAt).toLocaleDateString()}</dd></div>
              {metrics && (
                <div className="flex justify-between"><dt className="text-muted-foreground">Metrics computed</dt><dd className="text-xs text-muted-foreground tabular-nums">{new Date(metrics.computedAt).toLocaleString()}</dd></div>
              )}
            </dl>
          </ContentCardBody>
        </ContentCard>
        <ContentCard>
          <ContentCardHeader title="Tasks" subtitle={`${tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length} open`} />
          <ContentCardBody>
            <TasksPanel entityType="vendor" entityId={id} initialTasks={tasks} users={userOptions} />
          </ContentCardBody>
        </ContentCard>
      </div>

      <div id="pos-below"><ContentCard className="mt-6">
        <ContentCardHeader title="Orders" subtitle={`${pos.length} total · ${metrics?.activePoCount ?? 0} active`} />
        <ContentCardBody padded={false}>
          {pos.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No purchase orders.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>PO #</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Expected</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
              <TableBody>
                {pos.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell><Link href={`/dashboard/procurement/purchase-orders/${p.id}` as never} className="text-primary hover:underline">{p.poNumber ?? p.id.slice(0, 8)}</Link></TableCell>
                    <TableCell className="text-xs">{p.status}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{centsToSgd(p.totalCents)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">{p.expectedDeliveryAt ? new Date(p.expectedDeliveryAt).toLocaleDateString() : "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">{new Date(p.createdAt).toLocaleDateString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ContentCardBody>
      </ContentCard></div>

      <div id="invs-below"><ContentCard className="mt-6">
        <ContentCardHeader title="Invoices" subtitle={`${invs.length} total`} />
        <ContentCardBody padded={false}>
          {invs.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No supplier invoices.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Status</TableHead><TableHead>Match</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Invoice date</TableHead></TableRow></TableHeader>
              <TableBody>
                {invs.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell><Link href={`/dashboard/procurement/supplier-invoices/${i.id}` as never} className="text-primary hover:underline">{i.invoiceNumber}</Link></TableCell>
                    <TableCell className="text-xs">{i.status}</TableCell>
                    <TableCell className="text-xs">{i.matchSource}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{centsToSgd(i.totalCents)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">{new Date(i.invoiceDate).toLocaleDateString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ContentCardBody>
      </ContentCard></div>

      <ContentCard className="mt-6">
        <ContentCardHeader title="Notes" subtitle={`${notes.length} note${notes.length === 1 ? "" : "s"}`} />
        <ContentCardBody>
          <NotesPanel entityType="vendor" entityId={id} currentUserId={s.userId} initialNotes={notes} />
        </ContentCardBody>
      </ContentCard>

      {events.length > 0 && (
        <ContentCard className="mt-6">
          <ContentCardHeader title="Activity" />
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
  );
}
