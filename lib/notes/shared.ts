/**
 * Pure constants and types for notes — safe to import from client components.
 * No DB or server-only imports here.
 */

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
  edited: boolean;
};

/** 15-minute edit window for author-originated edits. Past this, edits
 *  are preserved but the client UI shows "edited" and the author will
 *  not be shown the edit button. */
export const NOTE_EDIT_WINDOW_MS = 15 * 60 * 1000;
