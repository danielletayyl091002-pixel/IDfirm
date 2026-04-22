import { and, asc, desc, eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { tags, entityTags, type TagColor, type TagEntityType } from "@/lib/db/schema";
import { requireEntity } from "@/lib/db/polymorphic";

export type TagRow = {
  id: string;
  name: string;
  color: TagColor;
  description: string | null;
  createdByUserId: string;
  createdAt: string;
};

export async function listFirmTags(firmId: string): Promise<TagRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      id: tags.id, name: tags.name, color: tags.color, description: tags.description,
      createdByUserId: tags.createdByUserId, createdAt: tags.createdAt,
    }).from(tags).orderBy(asc(dsql`lower(${tags.name})`));
    return rows.map((r) => ({ ...r, color: r.color as TagColor, createdAt: r.createdAt.toISOString() }));
  });
}

export async function listFirmTagsWithCounts(firmId: string): Promise<(TagRow & { count: number })[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      id: tags.id, name: tags.name, color: tags.color, description: tags.description,
      createdByUserId: tags.createdByUserId, createdAt: tags.createdAt,
      count: dsql<number>`count(${entityTags.tagId})::int`,
    }).from(tags)
      .leftJoin(entityTags, eq(entityTags.tagId, tags.id))
      .groupBy(tags.id)
      .orderBy(asc(dsql`lower(${tags.name})`));
    return rows.map((r) => ({ ...r, color: r.color as TagColor, createdAt: r.createdAt.toISOString() }));
  });
}

export async function createTag(
  firmId: string, userId: string, name: string, color: TagColor, description: string | null,
): Promise<{ ok: true; id: string } | { ok: false; error: "empty_name" | "name_too_long" | "duplicate" }> {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "empty_name" };
  if (trimmed.length > 50) return { ok: false, error: "name_too_long" };

  return withFirm(firmId, async (tx) => {
    // Check-then-insert: postgres.js aborts the whole tx on a constraint
    // violation, so try/catch inside the tx isn't reliable for recovery.
    // The race is effectively impossible at the per-firm tag scale.
    const existing = await tx.select({ id: tags.id }).from(tags)
      .where(dsql`lower(${tags.name}) = lower(${trimmed})`)
      .limit(1);
    if (existing.length > 0) return { ok: false as const, error: "duplicate" as const };

    const [row] = await tx.insert(tags).values({
      firmId, name: trimmed, color, description: description?.trim() || null, createdByUserId: userId,
    }).returning({ id: tags.id });
    return { ok: true as const, id: row!.id };
  });
}

export async function updateTag(firmId: string, tagId: string, patch: { name?: string; color?: TagColor; description?: string | null }) {
  return withFirm(firmId, async (tx) => {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.name != null) set.name = patch.name.trim();
    if (patch.color) set.color = patch.color;
    if ("description" in patch) set.description = patch.description?.trim() || null;
    const res = await tx.update(tags).set(set).where(eq(tags.id, tagId)).returning({ id: tags.id });
    return res.length > 0;
  });
}

export async function deleteTag(firmId: string, tagId: string) {
  return withFirm(firmId, async (tx) => {
    // entity_tags cascade-deletes via composite FK.
    const res = await tx.delete(tags).where(eq(tags.id, tagId)).returning({ id: tags.id });
    return res.length > 0;
  });
}

export async function tagEntity(
  firmId: string, userId: string, tagId: string, entityType: string, entityId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const gate = await requireEntity(firmId, entityType, entityId);
  if (!gate.ok) return { ok: false, error: gate.error };
  // TagEntityType is a subset that excludes project_milestone.
  if (!(entityType in TAG_ENTITY_TYPE_SET)) return { ok: false, error: "tag_not_allowed_for_entity_type" };

  return withFirm(firmId, async (tx) => {
    // Check-then-insert to avoid aborting tx on re-tag.
    const existing = await tx.select({ tagId: entityTags.tagId }).from(entityTags)
      .where(and(
        eq(entityTags.tagId, tagId),
        eq(entityTags.entityType, entityType),
        eq(entityTags.entityId, entityId),
      )).limit(1);
    if (existing.length > 0) return { ok: true as const };

    await tx.insert(entityTags).values({
      firmId, tagId, entityType, entityId, taggedByUserId: userId,
    });
    return { ok: true as const };
  });
}

// Whitelist of entity_types that accept tags (everything except project_milestone).
const TAG_ENTITY_TYPE_SET: Record<TagEntityType, true> = {
  lead: true, client: true, project: true, quote: true, contract: true, invoice: true,
  vendor: true, purchase_order: true, goods_received_note: true, supplier_invoice: true,
  payment_run: true, document: true, comms_message: true, variation: true,
};

export async function untagEntity(firmId: string, tagId: string, entityType: string, entityId: string) {
  return withFirm(firmId, async (tx) => {
    const res = await tx.delete(entityTags).where(and(
      eq(entityTags.tagId, tagId),
      eq(entityTags.entityType, entityType),
      eq(entityTags.entityId, entityId),
    )).returning({ tagId: entityTags.tagId });
    return res.length > 0;
  });
}

export async function listTagsForEntity(firmId: string, entityType: string, entityId: string): Promise<TagRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      id: tags.id, name: tags.name, color: tags.color, description: tags.description,
      createdByUserId: tags.createdByUserId, createdAt: tags.createdAt,
    }).from(entityTags)
      .innerJoin(tags, eq(tags.id, entityTags.tagId))
      .where(and(eq(entityTags.entityType, entityType), eq(entityTags.entityId, entityId)))
      .orderBy(asc(dsql`lower(${tags.name})`));
    return rows.map((r) => ({ ...r, color: r.color as TagColor, createdAt: r.createdAt.toISOString() }));
  });
}

export async function listEntitiesByTag(
  firmId: string, tagId: string, entityTypeFilter?: string,
): Promise<{ entityType: string; entityId: string; taggedAt: string }[]> {
  return withFirm(firmId, async (tx) => {
    const filters = [eq(entityTags.tagId, tagId),
      entityTypeFilter ? eq(entityTags.entityType, entityTypeFilter) : undefined,
    ].filter(Boolean);
    const rows = await tx.select({
      entityType: entityTags.entityType, entityId: entityTags.entityId, taggedAt: entityTags.taggedAt,
    }).from(entityTags).where(and(...(filters as [])))
      .orderBy(desc(entityTags.taggedAt));
    return rows.map((r) => ({ ...r, taggedAt: r.taggedAt.toISOString() }));
  });
}
