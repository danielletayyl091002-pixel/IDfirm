"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/sonner";
import {
  bulkSoftDeleteDocumentsAction, bulkRouteDocumentsAction, moveDocumentAction,
} from "../actions";

export function BulkBar({
  selected, onClear, canManageFolders,
}: {
  selected: Set<string>;
  onClear: () => void;
  canManageFolders: boolean;
}) {
  const router = useRouter();
  const [routeOpen, setRouteOpen] = React.useState(false);
  const [moveOpen, setMoveOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [projectId, setProjectId] = React.useState("");
  const [folderId, setFolderId] = React.useState("");
  const [pending, setPending] = React.useState(false);

  if (selected.size === 0) return null;
  const ids = Array.from(selected);

  async function doDelete() {
    setPending(true);
    try {
      const res = await bulkSoftDeleteDocumentsAction(ids);
      if (res.ok) {
        toast.success(`Deleted ${res.affected}`);
        onClear();
        setDeleteOpen(false);
        router.refresh();
      } else toast.error("Delete failed", { description: res.details ?? res.error });
    } finally { setPending(false); }
  }

  async function doRoute() {
    if (!/^[0-9a-f-]{36}$/i.test(projectId.trim())) {
      toast.error("Project UUID required"); return;
    }
    setPending(true);
    try {
      const res = await bulkRouteDocumentsAction(ids, projectId.trim());
      if (res.ok) {
        toast.success(`Routed ${res.affected}`);
        setRouteOpen(false); setProjectId(""); onClear(); router.refresh();
      } else toast.error("Route failed", { description: res.details ?? res.error });
    } finally { setPending(false); }
  }

  async function doMove() {
    setPending(true);
    try {
      const target = folderId.trim() || null;
      for (const id of ids) {
        await moveDocumentAction(id, target);
      }
      toast.success(`Moved ${ids.length}`);
      setMoveOpen(false); setFolderId(""); onClear(); router.refresh();
    } catch (e) {
      toast.error("Move failed", { description: (e as Error).message });
    } finally { setPending(false); }
  }

  return (
    <>
      <div className="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-fit flex-wrap items-center gap-2 rounded-full border bg-card px-4 py-2 shadow-lg">
        <span className="text-sm font-medium">{selected.size} selected</span>
        {canManageFolders && (
          <Button size="sm" variant="outline" onClick={() => setMoveOpen(true)}>Move…</Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setRouteOpen(true)}>Route to project…</Button>
        <Button size="sm" variant="destructive" onClick={() => setDeleteOpen(true)}>Delete</Button>
        <Button size="sm" variant="ghost" onClick={onClear} aria-label="Clear selection">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <Dialog open={routeOpen} onOpenChange={(o) => { if (!pending) setRouteOpen(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Route {selected.size} to project</DialogTitle>
            <DialogDescription>Paste the project UUID.</DialogDescription>
          </DialogHeader>
          <Label>Project UUID</Label>
          <Input value={projectId} onChange={(e) => setProjectId(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRouteOpen(false)} disabled={pending}>Cancel</Button>
            <Button onClick={doRoute} disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Route
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={moveOpen} onOpenChange={(o) => { if (!pending) setMoveOpen(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move {selected.size} to folder</DialogTitle>
            <DialogDescription>Folder UUID; leave blank for All documents.</DialogDescription>
          </DialogHeader>
          <Label>Folder UUID (optional)</Label>
          <Input value={folderId} onChange={(e) => setFolderId(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoveOpen(false)} disabled={pending}>Cancel</Button>
            <Button onClick={doMove} disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Move
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={(o) => { if (!pending) setDeleteOpen(o); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} document{selected.size === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription>Soft-deletes the selection. Hidden by default; can be restored by an admin.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteOpen(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doDelete} disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
