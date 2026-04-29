import Link from "next/link";
import { listFolders, listFolderContents } from "@/lib/db/queries/document-folders";
import { listDocuments } from "@/lib/db/queries/documents";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { ProjectDocumentsClient } from "../_parts/project-documents-client";
import type { FolderNode } from "../../../documents/_shared/types";

function buildTree(rows: Array<{
  id: string; name: string; parentFolderId: string | null;
  systemDefault: boolean; projectId: string | null;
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
    } else roots.push(node);
  }
  return roots;
}

export async function DocumentsTab({
  firmId, projectId, canManageFolders, folderId,
}: {
  firmId: string;
  projectId: string;
  canManageFolders: boolean;
  folderId: string | null;
}) {
  const [foldersRaw, allDocs, contents] = await Promise.all([
    listFolders(firmId, { projectId }),
    listDocuments(firmId),
    folderId ? listFolderContents(firmId, folderId) : Promise.resolve(null),
  ]);

  const projectDocs = allDocs.filter((d) => d.associatedProjectId === projectId || d.folderId !== null);
  const docRows = (folderId
    ? (contents?.documents ?? [])
    : projectDocs
  ).map((d) => ({
    id: d.id,
    displayName: d.displayName,
    originalFilename: d.originalFilename,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    thumbnailUrl: d.thumbnailUrl,
    storagePath: d.storagePath,
    receivedAt: d.receivedAt instanceof Date ? d.receivedAt.toISOString() : String(d.receivedAt),
    routingStatus: d.routingStatus,
    associatedProjectId: d.associatedProjectId,
    folderId: d.folderId,
    sourceChannel: d.sourceChannel,
  }));

  const tree = buildTree(foldersRaw.map((f) => ({
    id: f.id, name: f.name, parentFolderId: f.parentFolderId,
    systemDefault: f.systemDefault, projectId: f.projectId,
  })));

  return (
    <ContentCard>
      <ContentCardHeader
        title="Documents"
        subtitle={`${docRows.length} document${docRows.length === 1 ? "" : "s"}`}
        action={
          <Link
            href={`/dashboard/documents?project_id=${projectId}` as never}
            className="text-xs text-primary underline"
          >
            View all documents for this project
          </Link>
        }
      />
      <ContentCardBody>
        <ProjectDocumentsClient
          projectId={projectId}
          rows={docRows}
          folderTree={tree}
          activeFolderId={folderId}
          canManageFolders={canManageFolders}
        />
      </ContentCardBody>
    </ContentCard>
  );
}
