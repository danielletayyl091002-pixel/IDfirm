import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { getProjectScope } from "@/lib/auth/project-scope";
import { getDocument, recordDocumentView } from "@/lib/db/queries/documents";
import { listVersions } from "@/lib/db/queries/document-versions";
import { listFolders } from "@/lib/db/queries/document-folders";
import { EntityPanels } from "@/components/linked-entities/entity-panels";
import { DocTabBar, type DocTabKey } from "./_shared";
import { PreviewTab } from "./tabs/preview";
import { MetadataTab } from "./tabs/metadata";
import { VersionsTab } from "./tabs/versions";
import { ReplaceTab } from "./tabs/replace";

const ALL_TABS: DocTabKey[] = ["preview", "metadata", "versions", "replace", "linked"];
const LABELS: Record<DocTabKey, string> = {
  preview: "Preview", metadata: "Metadata", versions: "Versions",
  replace: "Replace", linked: "Linked",
};

export default async function DocDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const { tab: tabParam } = await searchParams;

  const ses = await sessionWithRole().catch(() => null);
  const doc = await getDocument(s.firmId, id);
  if (!doc) notFound();

  await recordDocumentView(s.firmId, id, s.userId, null).catch(() => {});

  const [versions, folders, projectScope] = await Promise.all([
    listVersions(s.firmId, id),
    listFolders(s.firmId, doc.associatedProjectId ? { projectId: doc.associatedProjectId } : undefined),
    // Slice multi-role-audit (SS-H2): resolve owner + supervisor of the
    // doc's associated project so designer_if_owner +
    // supervisor_if_assigned markers fire for the right users.
    doc.associatedProjectId ? getProjectScope(s.firmId, doc.associatedProjectId) : Promise.resolve({}),
  ]);

  const canReplace = ses ? hasPermission(ses, "DOCUMENT_VERSION_REPLACE", projectScope) : false;
  const canRestore = ses ? hasPermission(ses, "DOCUMENT_VERSION_RESTORE") : false;
  const canManage = ses ? hasPermission(ses, "DOCUMENT_FOLDER_MANAGE") : false;

  const visibleTabs: { key: DocTabKey; label: string }[] = ALL_TABS
    .filter((k) => k !== "replace" || canReplace)
    .map((k) => ({ key: k, label: LABELS[k] }));

  const requested = (ALL_TABS as string[]).includes(tabParam ?? "")
    ? (tabParam as DocTabKey) : "preview";
  const activeTab: DocTabKey = visibleTabs.some((t) => t.key === requested) ? requested : "preview";

  return (
    <div className="space-y-4">
      <Link href="/dashboard/documents" className="text-xs text-muted-foreground hover:underline">← Documents</Link>
      <div>
        <h1 className="text-2xl font-semibold">{doc.displayName ?? doc.originalFilename ?? "Document"}</h1>
        <p className="text-sm text-muted-foreground">
          {doc.mimeType} · {((doc.sizeBytes ?? 0) / 1024).toFixed(1)} KB · {doc.sourceChannel}
        </p>
      </div>
      <DocTabBar activeTab={activeTab} visibleTabs={visibleTabs} />

      {activeTab === "preview" && (
        <PreviewTab storagePath={doc.storagePath} mimeType={doc.mimeType} />
      )}
      {activeTab === "metadata" && (
        <MetadataTab
          id={doc.id}
          displayName={doc.displayName}
          originalFilename={doc.originalFilename}
          folderId={doc.folderId}
          folders={folders.map((f) => ({ id: f.id, name: f.name }))}
          sourceChannel={doc.sourceChannel}
          associatedProjectId={doc.associatedProjectId}
          mimeType={doc.mimeType}
          sizeBytes={doc.sizeBytes}
          extractedDataSource={doc.extractedDataSource}
          currentVersion={versions.find((v) => v.isCurrent)?.versionNumber ?? null}
          canManage={canManage}
        />
      )}
      {activeTab === "versions" && (
        <VersionsTab
          documentId={doc.id}
          versions={versions.map((v) => ({
            id: v.id,
            versionNumber: v.versionNumber,
            isCurrent: v.isCurrent,
            mimeType: v.mimeType,
            fileSizeBytes: v.fileSizeBytes,
            fileUrl: v.fileUrl,
            uploadedAt: v.uploadedAt instanceof Date ? v.uploadedAt.toISOString() : String(v.uploadedAt),
            replacementReason: v.replacementReason,
          }))}
          canRestore={canRestore}
        />
      )}
      {activeTab === "replace" && canReplace && (
        <ReplaceTab documentId={doc.id} />
      )}
      {activeTab === "linked" && (
        <EntityPanels firmId={s.firmId} entityType="document" entityId={doc.id} currentUserId={s.userId} />
      )}
    </div>
  );
}
