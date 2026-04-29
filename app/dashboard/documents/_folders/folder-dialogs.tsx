"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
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
  createFolderAction, renameFolderAction, deleteFolderAction, moveFolderAction,
} from "../actions";

export type FolderDialogState =
  | { kind: "closed" }
  | { kind: "create"; parentId: string | null }
  | { kind: "rename"; id: string; name: string }
  | { kind: "delete"; id: string; name: string }
  | { kind: "move"; id: string };

export function FolderDialogs({
  state, onClose, projectId,
}: {
  state: FolderDialogState;
  onClose: () => void;
  projectId: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [parentInput, setParentInput] = React.useState("");

  React.useEffect(() => {
    if (state.kind === "rename") setName(state.name);
    else if (state.kind === "create") setName("");
    setDescription("");
    setParentInput("");
  }, [state]);

  async function doCreate() {
    if (!name.trim() || state.kind !== "create") return;
    setPending(true);
    try {
      const res = await createFolderAction({
        name: name.trim(),
        projectId: projectId ?? null,
        parentFolderId: state.parentId,
        description: description.trim() || null,
      });
      if (res.ok) { toast.success("Folder created"); onClose(); router.refresh(); }
      else toast.error("Create failed");
    } catch (e) {
      toast.error("Create failed", { description: (e as Error).message });
    } finally { setPending(false); }
  }

  async function doRename() {
    if (state.kind !== "rename" || !name.trim()) return;
    setPending(true);
    try {
      const res = await renameFolderAction(state.id, name.trim());
      if (res.ok) { toast.success("Renamed"); onClose(); router.refresh(); }
      else toast.error("Rename failed");
    } catch (e) {
      toast.error("Rename failed", { description: (e as Error).message });
    } finally { setPending(false); }
  }

  async function doMove() {
    if (state.kind !== "move") return;
    setPending(true);
    try {
      const target = parentInput.trim() || null;
      const res = await moveFolderAction(state.id, target);
      if (res.ok) { toast.success("Moved"); onClose(); router.refresh(); }
      else toast.error("Move failed");
    } catch (e) {
      toast.error("Move failed", { description: (e as Error).message });
    } finally { setPending(false); }
  }

  async function doDelete() {
    if (state.kind !== "delete") return;
    setPending(true);
    try {
      const res = await deleteFolderAction(state.id);
      if (res.ok) { toast.success("Folder deleted"); onClose(); router.refresh(); }
      else toast.error("Delete failed");
    } catch (e) {
      toast.error("Delete failed", { description: (e as Error).message });
    } finally { setPending(false); }
  }

  if (state.kind === "create") {
    return (
      <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New folder</DialogTitle>
            <DialogDescription>{state.parentId ? "Create a sub-folder." : "Create a top-level folder."}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <div>
              <Label>Description (optional)</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button onClick={doCreate} disabled={pending || !name.trim()}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  if (state.kind === "rename") {
    return (
      <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rename folder</DialogTitle></DialogHeader>
          <div>
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button onClick={doRename} disabled={pending || !name.trim()}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  if (state.kind === "move") {
    return (
      <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move folder</DialogTitle>
            <DialogDescription>Enter the new parent folder UUID, or leave blank to move to top level.</DialogDescription>
          </DialogHeader>
          <div>
            <Label>New parent UUID (optional)</Label>
            <Input value={parentInput} onChange={(e) => setParentInput(e.target.value)} placeholder="00000000-…" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button onClick={doMove} disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Move
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  if (state.kind === "delete") {
    return (
      <AlertDialog open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete folder?</AlertDialogTitle>
            <AlertDialogDescription>
              "{state.name}" will be removed. The server rejects deletion if it has documents or sub-folders.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={onClose}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doDelete} disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  return null;
}
