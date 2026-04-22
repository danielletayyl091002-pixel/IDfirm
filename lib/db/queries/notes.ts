import { and, desc, eq, isNull, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { notes, users, type PolyEntityType } from "@/lib/db/schema";
import { requireEntity } from "@/lib/db/polymorphic";

export type NoteRow = {
  id: string;
  entityType: string;
  entityId: string;
  authorUserId: string | null;
  authorName: string | null;
  body: string;
  pinned: boolean;
  visibility: "internal" | "shared_with_client";
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  edited: boolean; // true if updated_at > created_at + 1s fudge
};

export type NotesListOpts = {
  pinnedOnly?: boolean;
  includeDeleted?: boolean;
  limit?: number;
};

/** 15-minute edit window for author-originated edits. Past this, edits
 *  are preserved but the client UI shows "edited" and the author will
 *  not be shown the edit button. */
export const NOTE_EDIT_WINDOW_MS = 15 * 60 * 1000;

export async function listForEntity(
  firmId: string,
  entityType: PolyEntityType,
  entityId: string,
  opts: NotesListOpts = {},
): Promise<NoteRow[]> {
  return withFirm(firmId, async (tx) => {
    const filters = [
      eq(notes.entityType, entityType),
      eq(notes.entityId, entityId),
      opts.includeDeleted ? undefined : isNull(notes.deletedAt),
      opts.pinnedOnly ? eq(notes.pinned, true) : undefined,
    ].filter(Boolean);

    const rows = await tx.select({
      id: notes.id, entityType: notes.entityType, entityId: notes.entityId,
      authorUserId: notes.authorUserId, authorName: users.name,
      body: notes.body, pinned: notes.pinned, visibility: notes.visibility,
      createdAt: notes.createdAt, updatedAt: notes.updatedAt, deletedAt: notes.deletedAt,
    })
      .from(notes)
      .leftJoin(users, eq(users.id, notes.authorUserId))
      .where(and(...(filters as [])))
      .orderBy(desc(notes.pinned), desc(notes.createdAt))
      .limit(opts.limit ?? 200);

    return rows.map(toRow);
  });
}

function toRow(r: {
  id: string; entityType: string; entityId: string;
  authorUserId: string | null; authorName: string | null;
  body: string; pinned: boolean; visibility: string;
  createdAt: Date; updatedAt: Date; deletedAt: Date | null;
}): NoteRow {
  return {
    id: r.id,
    entityType: r.entityType,
    entityId: r.entityId,
    authorUserId: r.authorUserId,
    authorName: r.authorName,
    body: r.body,
    pinned: r.pinned,
    visibility: (r.visibility === "shared_with_client" ? "shared_with_client" : "internal"),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: r.deletedAt?.toISOString() ?? null,
    edited: r.updatedAt.getTime() - r.createdAt.getTime() > 1000,
  };
}

export async function createNote(
  firmId: string,
  entityType: string,
  entityId: string,
  authorUserId: string | null,
  body: string,
  visibility: "internal" | "shared_with_client",
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const gate = await requireEntity(firmId, entityType, entityId);
  if (!gate.ok) return { ok: false, error: gate.error };
  if (!body.trim()) return { ok: false, error: "empty_body" };
  if (body.length > 10_000) return { ok: false, error: "body_too_long" };

  return withFirm(firmId, async (tx) => {
    const [row] = await tx.insert(notes).values({
      firmId, entityType: gate.entityType, entityId,
      authorUserId, body, visibility,
    }).returning({ id: notes.id });
    return { ok: true as const, id: row!.id };
  });
}

export async function updateNote(
  firmId: string,
  noteId: string,
  editorUserId: string,
  body: string,
  visibility?: "internal" | "shared_with_client",
): Promise<{ ok: true } | { ok: false; error: "not_found" | "edit_window_closed" | "not_author" | "empty_body" }> {
  if (!body.trim()) return { ok: false, error: "empty_body" };
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(notes).where(eq(notes.id, noteId));
    if (!row) return { ok: false as const, error: "not_found" };
    // Within the 15-minute window, only the author can edit. After the
    // window, editing is disabled via the UI — but we still enforce here.
    if (row.authorUserId !== editorUserId) return { ok: false as const, error: "not_author" };
    if (Date.now() - row.createdAt.getTime() > NOTE_EDIT_WINDOW_MS) {
      return { ok: false as const, error: "edit_window_closed" };
    }
    await tx.update(notes).set({
      body,
      visibility: visibility ?? row.visibility,
      updatedAt: new Date(),
    }).where(eq(notes.id, noteId));
    return { ok: true as const };
  });
}

export async function togglePin(firmId: string, noteId: string): Promise<{ ok: true; pinned: boolean } | { ok: false }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select({ pinned: notes.pinned }).from(notes).where(eq(notes.id, noteId));
    if (!row) return { ok: false as const };
    const next = !row.pinned;
    await tx.update(notes).set({ pinned: next, updatedAt: new Date() }).where(eq(notes.id, noteId));
    return { ok: true as const, pinned: next };
  });
}

export async function softDeleteNote(firmId: string, noteId: string, byUserId: string) {
  return withFirm(firmId, async (tx) => {
    const res = await tx.update(notes).set({
      deletedAt: new Date(), deletedByUserId: byUserId, updatedAt: new Date(),
    }).where(and(eq(notes.id, noteId), isNull(notes.deletedAt))).returning({ id: notes.id });
    return res.length > 0;
  });
}

export async function searchFirmNotes(firmId: string, query: string, limit = 50): Promise<NoteRow[]> {
  if (!query.trim()) return [];
  return withFirm(firmId, async (tx) => {
    // Use to_tsvector + plainto_tsquery so users can paste natural language.
    const rows = await tx.select({
      id: notes.id, entityType: notes.entityType, entityId: notes.entityId,
      authorUserId: notes.authorUserId, authorName: users.name,
      body: notes.body, pinned: notes.pinned, visibility: notes.visibility,
      createdAt: notes.createdAt, updatedAt: notes.updatedAt, deletedAt: notes.deletedAt,
    })
      .from(notes)
      .leftJoin(users, eq(users.id, notes.authorUserId))
      .where(and(
        isNull(notes.deletedAt),
        dsql`to_tsvector('english', ${notes.body}) @@ plainto_tsquery('english', ${query})`,
      ))
      .orderBy(desc(notes.createdAt))
      .limit(limit);
    return rows.map(toRow);
  });
}

export async function countNotesForEntity(firmId: string, entityType: PolyEntityType, entityId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` }).from(notes).where(and(
      eq(notes.entityType, entityType),
      eq(notes.entityId, entityId),
      isNull(notes.deletedAt),
    ));
    return r?.n ?? 0;
  });
}
