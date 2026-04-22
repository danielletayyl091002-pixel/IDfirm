"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pin, PinOff, Trash2, Pencil, Check, X, Users, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/sonner";
import type { NoteRow } from "@/lib/db/queries/notes";
import { NOTE_EDIT_WINDOW_MS } from "@/lib/db/queries/notes";
import {
  createNoteAction, updateNoteAction, togglePinAction, softDeleteNoteAction,
} from "@/app/dashboard/_polymorphic/notes-actions";

export function NotesPanel({
  entityType,
  entityId,
  currentUserId,
  initialNotes,
  className,
}: {
  entityType: string;
  entityId: string;
  currentUserId: string;
  initialNotes: NoteRow[];
  className?: string;
}) {
  const router = useRouter();
  const [notes, setNotes] = React.useState(initialNotes);
  React.useEffect(() => setNotes(initialNotes), [initialNotes]);

  const [body, setBody] = React.useState("");
  const [shared, setShared] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || pending) return;
    setPending(true);
    try {
      const res = await createNoteAction({
        entityType, entityId, body: body.trim(),
        visibility: shared ? "shared_with_client" : "internal",
      });
      if (res.ok) { toast.success("Note added"); setBody(""); setShared(false); router.refresh(); }
      else toast.error("Couldn't add note", { description: (res as { error: string }).error });
    } finally { setPending(false); }
  }

  const pinned = notes.filter((n) => n.pinned);
  const unpinned = notes.filter((n) => !n.pinned);

  return (
    <div className={className}>
      <form onSubmit={submit} className="space-y-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          maxLength={10_000}
          placeholder="Add a note — shown to the team (or share with the client via the toggle below)"
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch checked={shared} onCheckedChange={setShared} />
            {shared ? <><Users className="h-3 w-3" />Shared with client</> : <><Lock className="h-3 w-3" />Internal only</>}
          </label>
          <Button type="submit" size="sm" disabled={pending || !body.trim()}>
            {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
            Add note
          </Button>
        </div>
      </form>

      {notes.length === 0 && (
        <p className="mt-4 text-sm text-muted-foreground">No notes yet.</p>
      )}

      {pinned.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Pinned</div>
          <div className="space-y-2">
            {pinned.map((n) => <NoteItem key={n.id} note={n} currentUserId={currentUserId} />)}
          </div>
        </div>
      )}
      {unpinned.length > 0 && (
        <div className="mt-4 space-y-2">
          {unpinned.map((n) => <NoteItem key={n.id} note={n} currentUserId={currentUserId} />)}
        </div>
      )}
    </div>
  );
}

function NoteItem({ note, currentUserId }: { note: NoteRow; currentUserId: string }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(note.body);
  const [pending, setPending] = React.useState(false);

  const withinEditWindow =
    note.authorUserId === currentUserId
    && Date.now() - new Date(note.createdAt).getTime() <= NOTE_EDIT_WINDOW_MS;

  async function saveEdit() {
    if (!draft.trim() || draft === note.body) { setEditing(false); return; }
    setPending(true);
    try {
      const res = await updateNoteAction(note.id, draft.trim());
      if (res.ok) { toast.success("Note updated"); setEditing(false); router.refresh(); }
      else toast.error("Couldn't update", { description: res.error });
    } finally { setPending(false); }
  }

  async function pin() {
    const res = await togglePinAction(note.id);
    if (!res.ok) toast.error("Couldn't pin");
    else router.refresh();
  }

  async function doDelete() {
    const res = await softDeleteNoteAction(note.id);
    if (!res.ok) toast.error("Couldn't delete");
    else { toast.success("Note deleted"); router.refresh(); }
  }

  return (
    <div className="group rounded-lg border bg-background p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{note.authorName ?? "System"}</span>
          <span className="tabular-nums">{new Date(note.createdAt).toLocaleString()}</span>
          {note.edited && <span className="italic">· edited</span>}
          {note.visibility === "shared_with_client" && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-medium text-accent-foreground">
              <Users className="h-2.5 w-2.5" />client
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
          <Button size="icon" variant="ghost" aria-label={note.pinned ? "Unpin" : "Pin"} onClick={pin}>
            {note.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          </Button>
          {withinEditWindow && !editing && (
            <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => { setDraft(note.body); setEditing(true); }}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
          <ConfirmDialog
            trigger={<Button size="icon" variant="ghost" aria-label="Delete note"><Trash2 className="h-3.5 w-3.5" /></Button>}
            title="Delete note?"
            description="Soft-deletes the note — it's hidden from the default view but preserved in the audit trail."
            confirmLabel="Delete"
            destructive
            onConfirm={doDelete}
          />
        </div>
      </div>
      {editing ? (
        <div className="mt-2 space-y-2">
          <textarea
            value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={10_000}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={pending}>
              <X className="mr-1 h-3 w-3" />Cancel
            </Button>
            <Button size="sm" onClick={saveEdit} disabled={pending || !draft.trim()}>
              {pending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
              <Check className="mr-1 h-3 w-3" />Save
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed">{note.body}</p>
      )}
    </div>
  );
}
