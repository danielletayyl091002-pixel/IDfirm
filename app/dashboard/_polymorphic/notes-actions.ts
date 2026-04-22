"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import {
  listForEntity, createNote, updateNote, togglePin, softDeleteNote, searchFirmNotes,
} from "@/lib/db/queries/notes";
import { EntityTypeSchema } from "@/lib/validation/polymorphic";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

const CreateNoteSchema = z.object({
  entityType: EntityTypeSchema,
  entityId: z.string().uuid(),
  body: z.string().min(1).max(10_000),
  visibility: z.enum(["internal", "shared_with_client"]).default("internal"),
});

export async function createNoteAction(raw: unknown) {
  const s = await session();
  const input = CreateNoteSchema.parse(raw);
  const res = await createNote(s.firmId, input.entityType, input.entityId, s.userId, input.body, input.visibility);
  revalidatePath(`/dashboard/${input.entityType}s/${input.entityId}`);
  return res;
}

export async function updateNoteAction(noteId: string, body: string, visibility?: "internal" | "shared_with_client") {
  const s = await session();
  z.string().uuid().parse(noteId);
  const b = z.string().min(1).max(10_000).parse(body);
  const v = visibility ? z.enum(["internal", "shared_with_client"]).parse(visibility) : undefined;
  return updateNote(s.firmId, noteId, s.userId, b, v);
}

export async function togglePinAction(noteId: string) {
  const s = await session();
  z.string().uuid().parse(noteId);
  return togglePin(s.firmId, noteId);
}

export async function softDeleteNoteAction(noteId: string) {
  const s = await session();
  z.string().uuid().parse(noteId);
  const ok = await softDeleteNote(s.firmId, noteId, s.userId);
  return { ok };
}

export async function listNotesForEntityAction(entityType: string, entityId: string) {
  const s = await session();
  const t = EntityTypeSchema.parse(entityType);
  z.string().uuid().parse(entityId);
  return listForEntity(s.firmId, t, entityId);
}

export async function searchNotesAction(query: string) {
  const s = await session();
  const q = z.string().max(500).parse(query);
  return searchFirmNotes(s.firmId, q);
}
