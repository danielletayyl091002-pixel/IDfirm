"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Grid } from "../_grid/grid";
import { ListView } from "../_list/list";
import { DropZone } from "../_upload/drop-zone";
import { BulkBar } from "../_bulk/bulk-bar";
import type { DocCardRow } from "./types";

/**
 * Client-side wrapper that owns selection + drag-drop state, and switches
 * between grid/list views. The shell page handles URL state; this component
 * handles in-memory interaction.
 */
export function DocumentsBrowser({
  rows, view, folderId, projectId, canManageFolders,
}: {
  rows: DocCardRow[];
  view: "grid" | "list";
  folderId: string | null;
  projectId: string | null;
  canManageFolders: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  React.useEffect(() => {
    setSelected(new Set());
  }, [rows]);

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <DropZone
      folderId={folderId === "root" ? null : folderId}
      projectId={projectId}
      onUploaded={() => router.refresh()}
      canBulk={canManageFolders}
    >
      {view === "grid" ? (
        <Grid rows={rows} selected={selected} onToggle={toggle} />
      ) : (
        <ListView rows={rows} selected={selected} onToggle={toggle} />
      )}
      <BulkBar
        selected={selected}
        onClear={() => setSelected(new Set())}
        canManageFolders={canManageFolders}
      />
    </DropZone>
  );
}
