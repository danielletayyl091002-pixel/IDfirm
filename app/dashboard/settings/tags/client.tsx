"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ContentCard } from "@/components/layout/content-card";
import { TagChip } from "@/components/tags/tag-chip";
import { toast } from "@/components/ui/sonner";
import { TAG_COLORS, type TagColor } from "@/lib/db/schema";
import type { TagRow } from "@/lib/db/queries/tags";
import { createTagAction, updateTagAction, deleteTagAction } from "@/app/dashboard/_polymorphic/tags-actions";

export function TagsManagerClient({ initialTags }: { initialTags: (TagRow & { count: number })[] }) {
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<(TagRow & { count: number }) | null>(null);

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />New tag</Button>
      </div>

      {initialTags.length > 0 && (
        <ContentCard padded>
          <ul className="divide-y">
            {initialTags.map((t) => (
              <li key={t.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <TagChip name={t.name} color={t.color} />
                  {t.description && <span className="text-xs text-muted-foreground">{t.description}</span>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground tabular-nums">{t.count} {t.count === 1 ? "entity" : "entities"}</span>
                  <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEditing(t)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <ConfirmDialog
                    trigger={<Button size="icon" variant="ghost" aria-label="Delete tag"><Trash2 className="h-3.5 w-3.5" /></Button>}
                    title={`Delete tag "${t.name}"?`}
                    description={`This will remove the tag from all ${t.count} entities it's applied to. The entities themselves are not deleted.`}
                    confirmLabel="Delete"
                    destructive
                    onConfirm={async () => {
                      const res = await deleteTagAction(t.id);
                      if (res.ok) { toast.success("Tag deleted"); router.refresh(); }
                      else toast.error("Couldn't delete");
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </ContentCard>
      )}

      {(creating || editing) && (
        <TagDialog
          mode={creating ? "create" : "edit"}
          initial={editing}
          onClose={(changed) => { setCreating(false); setEditing(null); if (changed) router.refresh(); }}
        />
      )}
    </>
  );
}

function TagDialog({ mode, initial, onClose }: {
  mode: "create" | "edit";
  initial: (TagRow & { count: number }) | null;
  onClose: (changed: boolean) => void;
}) {
  const [name, setName] = React.useState(initial?.name ?? "");
  const [color, setColor] = React.useState<TagColor>(initial?.color ?? "emerald");
  const [description, setDescription] = React.useState(initial?.description ?? "");
  const [pending, setPending] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setPending(true);
    try {
      const res = mode === "create"
        ? await createTagAction({ name: name.trim(), color, description: description.trim() || null })
        : await updateTagAction(initial!.id, { name: name.trim(), color, description: description.trim() || null });
      if (res.ok) { toast.success(mode === "create" ? "Tag created" : "Tag updated"); onClose(true); }
      else toast.error("Save failed", { description: (res as { error?: string }).error });
    } finally { setPending(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(false); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "New tag" : "Edit tag"}</DialogTitle>
          <DialogDescription>Firm-wide tag. Name must be unique (case-insensitive).</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} autoFocus required /></div>
          <div>
            <Label>Color</Label>
            <Select value={color} onValueChange={(v) => setColor(v as TagColor)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TAG_COLORS.map((c) => (
                  <SelectItem key={c} value={c}>
                    <span className="inline-flex items-center gap-2">
                      <TagChip name={c} color={c as TagColor} size="xs" />
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Description (optional)</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
          </div>
          <div className="flex justify-between gap-2">
            <TagChip name={name || "Preview"} color={color} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onClose(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending || !name.trim()}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mode === "create" ? "Create" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
