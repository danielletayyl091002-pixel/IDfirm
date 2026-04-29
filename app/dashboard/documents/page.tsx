import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { listFolders, listFolderContents } from "@/lib/db/queries/document-folders";
import { listDocuments } from "@/lib/db/queries/documents";
import { listProjects } from "@/lib/db/queries/projects";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { FileText } from "lucide-react";
import type { DocCardRow, FolderNode } from "./_shared/types";
import { FolderSidebar } from "./_folders/sidebar";
import { DocumentsToolbar } from "./_shared/toolbar";
import { DocumentsBrowser } from "./_shared/browser";

export const dynamic = "force-dynamic";

function buildTree(rows: Array<{
  id: string; name: string; parentFolderId: string | null;
  systemDefault: boolean; projectId: string | null; sortOrder: number;
}>): FolderNode[] {
  const map = new Map<string, FolderNode>();
  for (const r of rows) {
    map.set(r.id, {
      id: r.id, name: r.name, parentFolderId: r.parentFolderId,
      systemDefault: r.systemDefault, projectId: r.projectId, children: [],
    });
  }
  const roots: FolderNode[] = [];
  for (const node of map.values()) {
    if (node.parentFolderId && map.has(node.parentFolderId)) {
      map.get(node.parentFolderId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string; source_type?: string; project_id?: string;
    folder_id?: string; view?: string;
  }>;
}) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const ses = await sessionWithRole().catch(() => null);
  const canManageFolders = ses ? hasPermission(ses, "DOCUMENT_FOLDER_MANAGE") : false;

  const folderId = sp.folder_id ?? null;
  const view = sp.view === "list" ? "list" : "grid";

  const [foldersRaw, contents, projectListing] = await Promise.all([
    listFolders(s.firmId, sp.project_id ? { projectId: sp.project_id } : undefined),
    folderId === null && !sp.q && !sp.source_type && !sp.project_id
      ? listFolderContents(s.firmId, null)
      : Promise.resolve(null),
    listProjects({ firmId: s.firmId }),
  ]);

  // When a folder is selected, fetch by folder. Otherwise fall back to the
  // unified document listing (with search/filter passthrough as a future hook).
  let docRows: DocCardRow[];
  if (folderId !== null || sp.q || sp.source_type || sp.project_id) {
    const all = await listDocuments(s.firmId);
    docRows = all
      .filter((d) => {
        if (folderId === "root") return d.folderId === null;
        if (folderId) return d.folderId === folderId;
        return true;
      })
      .filter((d) => sp.project_id ? d.associatedProjectId === sp.project_id : true)
      .filter((d) => sp.source_type ? d.sourceChannel === sp.source_type : true)
      .filter((d) => {
        if (!sp.q) return true;
        const q = sp.q.toLowerCase();
        return ((d.displayName ?? "") + " " + (d.originalFilename ?? "")).toLowerCase().includes(q);
      })
      .map(toDocCardRow);
  } else if (contents) {
    docRows = contents.documents.map(toDocCardRow);
  } else {
    docRows = (await listDocuments(s.firmId)).map(toDocCardRow);
  }

  const folderTree = buildTree(foldersRaw.map((f) => ({
    id: f.id, name: f.name, parentFolderId: f.parentFolderId,
    systemDefault: f.systemDefault, projectId: f.projectId, sortOrder: f.sortOrder,
  })));

  return (
    <div>
      <PageHeader title="Documents" subtitle={s.firmName} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[260px_1fr]">
        <FolderSidebar
          tree={folderTree}
          activeFolderId={folderId}
          canManage={canManageFolders}
          projectId={sp.project_id ?? null}
        />
        <div className="space-y-3">
          <DocumentsToolbar
            initialSearch={sp.q ?? ""}
            sourceType={sp.source_type ?? ""}
            projectId={sp.project_id ?? ""}
            folderId={folderId}
            view={view}
            projects={projectListing.rows.map((p) => ({ id: p.id, name: p.name }))}
            canManageFolders={canManageFolders}
          />
          {docRows.length === 0 ? (
            <ContentCard padded>
              <EmptyState
                icon={FileText}
                title="No documents in this folder."
                description="Upload, or drop files anywhere on this page."
              />
            </ContentCard>
          ) : (
            <DocumentsBrowser
              rows={docRows}
              view={view}
              folderId={folderId}
              projectId={sp.project_id ?? null}
              canManageFolders={canManageFolders}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function toDocCardRow(d: {
  id: string; displayName: string | null; originalFilename: string | null;
  mimeType: string | null; sizeBytes: number | null; thumbnailUrl: string | null;
  storagePath: string; receivedAt: Date | string; routingStatus: string;
  associatedProjectId: string | null; folderId: string | null; sourceChannel: string;
}): DocCardRow {
  return {
    id: d.id,
    displayName: d.displayName,
    originalFilename: d.originalFilename,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    thumbnailUrl: d.thumbnailUrl,
    storagePath: d.storagePath,
    receivedAt: typeof d.receivedAt === "string" ? d.receivedAt : d.receivedAt.toISOString(),
    routingStatus: d.routingStatus,
    associatedProjectId: d.associatedProjectId,
    folderId: d.folderId,
    sourceChannel: d.sourceChannel,
  };
}
