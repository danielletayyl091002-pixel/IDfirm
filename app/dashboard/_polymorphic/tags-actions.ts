"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import {
  createTag, updateTag, deleteTag, tagEntity, untagEntity,
} from "@/lib/db/queries/tags";
import { TAG_COLORS } from "@/lib/db/schema";
import { TagEntityTypeSchema } from "@/lib/validation/polymorphic";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

const ColorSchema = z.enum(TAG_COLORS as unknown as [typeof TAG_COLORS[number], ...typeof TAG_COLORS[number][]]);

const CreateTagSchema = z.object({
  name: z.string().min(1).max(50),
  color: ColorSchema.default("emerald"),
  description: z.string().max(500).nullable().optional(),
});

export async function createTagAction(raw: unknown) {
  const s = await session();
  const input = CreateTagSchema.parse(raw);
  const res = await createTag(s.firmId, s.userId, input.name, input.color, input.description ?? null);
  revalidatePath("/dashboard/settings/tags");
  return res;
}

export async function updateTagAction(tagId: string, raw: unknown) {
  const s = await session();
  z.string().uuid().parse(tagId);
  const patch = CreateTagSchema.partial().parse(raw);
  const ok = await updateTag(s.firmId, tagId, patch);
  revalidatePath("/dashboard/settings/tags");
  return { ok };
}

export async function deleteTagAction(tagId: string) {
  const s = await session();
  z.string().uuid().parse(tagId);
  const ok = await deleteTag(s.firmId, tagId);
  revalidatePath("/dashboard/settings/tags");
  return { ok };
}

export async function tagEntityAction(tagId: string, entityType: string, entityId: string) {
  const s = await session();
  z.string().uuid().parse(tagId);
  const t = TagEntityTypeSchema.parse(entityType);
  z.string().uuid().parse(entityId);
  const res = await tagEntity(s.firmId, s.userId, tagId, t, entityId);
  revalidatePath(`/dashboard/${t.replace("_", "-")}s/${entityId}`);
  return res;
}

export async function untagEntityAction(tagId: string, entityType: string, entityId: string) {
  const s = await session();
  z.string().uuid().parse(tagId);
  const t = TagEntityTypeSchema.parse(entityType);
  z.string().uuid().parse(entityId);
  const ok = await untagEntity(s.firmId, tagId, t, entityId);
  revalidatePath(`/dashboard/${t.replace("_", "-")}s/${entityId}`);
  return { ok };
}
