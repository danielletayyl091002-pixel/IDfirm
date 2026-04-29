"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { FolderSidebar } from "../../../documents/_folders/sidebar";
import { Grid } from "../../../documents/_grid/grid";
import { DropZone } from "../../../documents/_upload/drop-zone";
import { UploadButton } from "../../../documents/_upload/upload-button";
import type { DocCardRow, FolderNode } from "../../../documents/_shared/types";

export function ProjectDocumentsClient({
  projectId, rows, folderTree, activeFolderId, canManageFolders,
}: {
  projectId: string;
  rows: DocCardRow[];
  folderTree: FolderNode[];
  activeFolderId: string | null;
  canManageFolders: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  React.useEffect(() => setSelected(new Set()), [rows]);

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[240px_1fr]">
      <FolderSidebar
        tree={folderTree}
        activeFolderId={activeFolderId}
        canManage={canManageFolders}
        projectId={projectId}
      />
      <div className="space-y-3">
        <div className="flex items-center justify-end">
          <UploadButton
            folderId={activeFolderId === "root" ? null : activeFolderId}
            projectId={projectId}
            canBulk={canManageFolders}
          />
        </div>
        <DropZone
          folderId={activeFolderId === "root" ? null : activeFolderId}
          projectId={projectId}
          onUploaded={() => router.refresh()}
          canBulk={canManageFolders}
        >
          {rows.length === 0 ? (
            <div className="rounded-2xl border border-dashed py-12 text-center text-sm text-muted-foreground">
              No documents yet — drop files here.
            </div>
          ) : (
            <Grid rows={rows} selected={selected} onToggle={toggle} />
          )}
        </DropZone>
      </div>
    </div>
  );
}
