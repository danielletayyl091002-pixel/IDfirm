import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { getVendor } from "@/lib/db/queries/vendors";
import { listForEntity as listNotesForEntity } from "@/lib/db/queries/notes";
import { listForEntity as listTasksForEntity } from "@/lib/db/queries/tasks";
import { listTagsForEntity, listFirmTags } from "@/lib/db/queries/tags";
import { listFirmUsersBasic } from "@/lib/db/queries/projects";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { NotesPanel } from "@/components/notes/notes-panel";
import { TasksPanel } from "@/components/tasks/tasks-panel";
import { EntityTagsDisplay } from "@/components/tags/entity-tags-display";

/**
 * Vendor detail — stub page that anchors polymorphic notes + tasks + tags.
 * Vendor 360° (purchase history, cost analysis, etc.) is slice 3A.3.
 * This stub unblocks the polymorphic pattern on vendors without
 * committing to the larger feature scope yet.
 */
export default async function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const vendor = await getVendor(s.firmId, id);
  if (!vendor) notFound();

  const [notes, tasks, currentTags, firmTags, firmUsers] = await Promise.all([
    listNotesForEntity(s.firmId, "vendor", id),
    listTasksForEntity(s.firmId, "vendor", id),
    listTagsForEntity(s.firmId, "vendor", id),
    listFirmTags(s.firmId),
    listFirmUsersBasic(s.firmId),
  ]);
  const userOptions = firmUsers.map((u) => ({ id: u.id, name: u.name }));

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

      <div className="grid gap-6 md:grid-cols-2">
        <ContentCard>
          <ContentCardHeader title="Contact" />
          <ContentCardBody>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Email</dt><dd>{vendor.contactEmail ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Bank account</dt><dd className="font-mono text-xs">{vendor.bankAccount ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Xero contact</dt><dd className="font-mono text-xs">{vendor.xeroContactId ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Added</dt><dd className="text-xs text-muted-foreground tabular-nums">{new Date(vendor.createdAt).toLocaleDateString()}</dd></div>
            </dl>
            <p className="mt-4 text-xs italic text-muted-foreground">Vendor 360° view (PO history, spend, performance) lands in slice 3A.3.</p>
          </ContentCardBody>
        </ContentCard>
        <ContentCard>
          <ContentCardHeader title="Tasks" subtitle={`${tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length} open`} />
          <ContentCardBody>
            <TasksPanel entityType="vendor" entityId={id} initialTasks={tasks} users={userOptions} />
          </ContentCardBody>
        </ContentCard>
      </div>

      <ContentCard className="mt-6">
        <ContentCardHeader title="Notes" subtitle={`${notes.length} note${notes.length === 1 ? "" : "s"}`} />
        <ContentCardBody>
          <NotesPanel entityType="vendor" entityId={id} currentUserId={s.userId} initialNotes={notes} />
        </ContentCardBody>
      </ContentCard>
    </div>
  );
}
