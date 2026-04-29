"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  ChevronRight, ChevronDown, Folder, FolderOpen, Lock, Plus, MoreHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FolderDialogs, type FolderDialogState } from "./folder-dialogs";
import type { FolderNode } from "../_shared/types";

export function FolderSidebar({
  tree, activeFolderId, canManage, projectId,
}: {
  tree: FolderNode[];
  activeFolderId: string | null;
  canManage: boolean;
  projectId: string | null;
}) {
  const [dialog, setDialog] = React.useState<FolderDialogState>({ kind: "closed" });

  return (
    <aside className="rounded-2xl border bg-card p-3 shadow-sm md:sticky md:top-4 md:self-start">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Folders</h2>
        {canManage && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setDialog({ kind: "create", parentId: null })}
            aria-label="New folder"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
      <nav className="space-y-0.5 text-sm">
        <FolderRow
          node={{
            id: "root", name: "All documents", parentFolderId: null,
            systemDefault: true, projectId: null, children: [],
          }}
          activeFolderId={activeFolderId}
          canManage={false}
          onAction={() => {}}
          depth={0}
          forceLeaf
        />
        {tree.map((n) => (
          <FolderRow
            key={n.id}
            node={n}
            activeFolderId={activeFolderId}
            canManage={canManage}
            onAction={setDialog}
            depth={0}
          />
        ))}
      </nav>
      <FolderDialogs
        state={dialog}
        onClose={() => setDialog({ kind: "closed" })}
        projectId={projectId}
      />
    </aside>
  );
}

function FolderRow({
  node, activeFolderId, canManage, onAction, depth, forceLeaf,
}: {
  node: FolderNode;
  activeFolderId: string | null;
  canManage: boolean;
  onAction: (s: FolderDialogState) => void;
  depth: number;
  forceLeaf?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [expanded, setExpanded] = React.useState(true);
  const isActive = (activeFolderId ?? "") === node.id;
  const hasChildren = !forceLeaf && node.children.length > 0;
  const Icon = expanded && hasChildren ? FolderOpen : Folder;

  function navigate() {
    const params = new URLSearchParams(sp);
    params.set("folder_id", node.id);
    router.replace(`${pathname}?${params.toString()}` as never, { scroll: false });
  }

  return (
    <div>
      <div
        className={`group flex items-center gap-1 rounded px-1.5 py-1 hover:bg-muted ${
          isActive ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : ""
        }`}
        style={{ paddingLeft: `${depth * 12 + 6}px` }}
      >
        {hasChildren ? (
          <button
            type="button"
            className="flex h-4 w-4 items-center justify-center text-muted-foreground"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? "Collapse" : "Expand"}
          >
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        ) : (
          <span className="inline-block h-4 w-4" />
        )}
        <button type="button" onClick={navigate} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{node.name}</span>
          {node.systemDefault && !forceLeaf && (
            <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="System folder" />
          )}
        </button>
        {canManage && !node.systemDefault && !forceLeaf && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="h-6 w-6 opacity-0 group-hover:opacity-100" aria-label={`Folder actions for ${node.name}`}>
                <MoreHorizontal className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onAction({ kind: "rename", id: node.id, name: node.name })}>
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAction({ kind: "create", parentId: node.id })}>
                New sub-folder
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAction({ kind: "move", id: node.id })}>
                Move
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive"
                onClick={() => onAction({ kind: "delete", id: node.id, name: node.name })}
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {hasChildren && expanded && (
        <div>
          {node.children.map((c) => (
            <FolderRow
              key={c.id}
              node={c}
              activeFolderId={activeFolderId}
              canManage={canManage}
              onAction={onAction}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}
