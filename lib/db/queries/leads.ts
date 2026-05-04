import { and, asc, desc, eq, ilike, or, sql as dsql } from "drizzle-orm";
import { db, withFirm } from "@/lib/db/client";
import { leads, users, firms, events, type PropertyCategory } from "@/lib/db/schema";
import type { LeadIntakeInput, LeadRow } from "@/lib/validation/lead";
import { budgetBandToCents } from "@/lib/validation/lead";
import { legacyPropertyType, getDefaultsForCategory } from "@/lib/property/classification";
import { encodeCursor, decodeCursor, PAGE_SIZE, type Cursor } from "@/lib/validation/pagination";

/** Lookup firm by public slug. Used by the intake route — no session available. */
export async function findFirmBySlug(slug: string): Promise<{ id: string; name: string; slug: string } | null> {
  const [row] = await db.select({ id: firms.id, name: firms.name, slug: firms.slug }).from(firms).where(eq(firms.slug, slug));
  return row ?? null;
}

/** Submit a public lead. Atomic: lead insert + lead.created event in one tx. */
export async function submitLead(firmId: string, input: LeadIntakeInput): Promise<{ id: string }> {
  const band = budgetBandToCents(input.budgetBand);
  const defaults = getDefaultsForCategory(input.propertyCategory);
  return withFirm(firmId, async (tx) => {
    const [inserted] = await tx
      .insert(leads)
      .values({
        firmId,
        // gap-hunt schema-fixes: honor "how did you hear about us"
        // dropdown when present; default to web (legacy behavior).
        source: input.source ?? "web",
        rawInput: { ...(input as unknown as Record<string, unknown>), pdpaConsentAt: new Date().toISOString() },
        propertyCategory: input.propertyCategory,
        hdbSubtype: input.hdbSubtype as never,
        hdbRoomType: input.hdbRoomType as never,
        floorAreaSqft: input.floorAreaSqft ?? null,
        floorLevel: input.floorLevel ?? null,
        yearBuilt: input.yearBuilt ?? null,
        tenure: input.tenure as never,
        leaseRemainingYears: input.leaseRemainingYears ?? null,
        conservationStatus: defaults.conservationStatus,
        strataManaged: defaults.strataManaged,
        scopeSummary: input.scopeDescription.slice(0, 500),
        budgetBandMinCents: band.min,
        budgetBandMaxCents: band.max,
        timeline: input.timeline,
        status: "new",
        qualifiedAt: null,
      })
      .returning({ id: leads.id });

    await tx.insert(events).values({
      firmId,
      name: "lead.created",
      subjectType: "lead",
      subjectId: inserted!.id,
      payload: { source: "web", budgetBand: input.budgetBand },
    });

    return { id: inserted!.id };
  });
}

export type LeadSort =
  | "created_at:desc" | "created_at:asc"
  | "status:asc"      | "status:desc";

export type LeadListParams = {
  firmId: string;
  status?: string;
  propertyType?: string;
  search?: string;
  sort?: LeadSort;
  cursor?: string | null;
};

export async function listLeads(p: LeadListParams): Promise<{ rows: LeadRow[]; nextCursor: string | null }> {
  return withFirm(p.firmId, async (tx) => {
    const sort: LeadSort = p.sort ?? "created_at:desc";
    const isDefaultSort = sort === "created_at:desc";
    const cursor = decodeCursor(p.cursor ?? null);

    // Legacy propertyType filter ("hdb"/"condo"/"landed"/"commercial") maps
    // to the set of property_category values whose legacyPropertyType()
    // resolves to that bucket.
    const matchingCategories = p.propertyType
      ? (["hdb", "condo", "apartment_non_strata", "cluster_house",
          "landed_terrace", "landed_semi_detached", "landed_detached",
          "landed_bungalow", "good_class_bungalow", "penthouse", "townhouse",
          "walkup_apartment", "shophouse_residential",
          "shophouse_commercial_conservation", "commercial_office",
          "commercial_retail", "commercial_fnb", "industrial",
          "mixed_use", "other"] as PropertyCategory[])
        .filter((c) => legacyPropertyType(c) === p.propertyType)
      : null;
    const filters = [
      p.status ? eq(leads.status, p.status as never) : undefined,
      matchingCategories && matchingCategories.length > 0
        ? dsql`${leads.propertyCategory}::text IN (${dsql.join(matchingCategories.map((c) => dsql`${c}`), dsql`, `)})`
        : undefined,
      p.search
        ? or(
            ilike(dsql`${leads.rawInput} ->> 'name'`, `%${p.search}%`),
            ilike(dsql`${leads.rawInput} ->> 'email'`, `%${p.search}%`),
          )
        : undefined,
      isDefaultSort && cursor
        ? dsql`(${leads.createdAt}, ${leads.id}) < (${new Date(cursor.createdAt)}, ${cursor.id})`
        : undefined,
    ].filter(Boolean);

    const orderBy = (() => {
      switch (sort) {
        case "created_at:asc":  return [asc(leads.createdAt),  asc(leads.id)];
        case "status:asc":      return [asc(leads.status),     desc(leads.createdAt)];
        case "status:desc":     return [desc(leads.status),    desc(leads.createdAt)];
        case "created_at:desc":
        default:                return [desc(leads.createdAt), desc(leads.id)];
      }
    })();

    const rows = await tx
      .select({
        id: leads.id,
        createdAt: leads.createdAt,
        status: leads.status,
        propertyCategory: leads.propertyCategory,
        hdbSubtype: leads.hdbSubtype,
        hdbRoomType: leads.hdbRoomType,
        floorAreaSqft: leads.floorAreaSqft,
        tenure: leads.tenure,
        conservationStatus: leads.conservationStatus,
        strataManaged: leads.strataManaged,
        assignedTo: leads.assignedTo,
        assignedToName: users.name,
        rawInput: leads.rawInput,
        timeline: leads.timeline,
        budgetBandMinCents: leads.budgetBandMinCents,
        // pdpa_consent_at is stored inside raw_input (leads has no column for it);
        // derived in toRow() below.
      })
      .from(leads)
      .leftJoin(users, eq(users.id, leads.assignedTo))
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(...orderBy)
      .limit(PAGE_SIZE + 1);

    const page = rows.slice(0, PAGE_SIZE);
    const nextCursorObj: Cursor | null = isDefaultSort && rows.length > PAGE_SIZE
      ? { createdAt: page[page.length - 1]!.createdAt.toISOString(), id: page[page.length - 1]!.id }
      : null;

    return {
      rows: page.map((r) => toRow(r)),
      nextCursor: nextCursorObj ? encodeCursor(nextCursorObj) : null,
    };
  });
}

export async function getLead(firmId: string, id: string): Promise<LeadRow | null> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx
      .select({
        id: leads.id,
        createdAt: leads.createdAt,
        status: leads.status,
        propertyCategory: leads.propertyCategory,
        hdbSubtype: leads.hdbSubtype,
        hdbRoomType: leads.hdbRoomType,
        floorAreaSqft: leads.floorAreaSqft,
        tenure: leads.tenure,
        conservationStatus: leads.conservationStatus,
        strataManaged: leads.strataManaged,
        assignedTo: leads.assignedTo,
        assignedToName: users.name,
        rawInput: leads.rawInput,
        timeline: leads.timeline,
        budgetBandMinCents: leads.budgetBandMinCents,
        // pdpa_consent_at is stored inside raw_input (leads has no column for it);
        // derived in toRow() below.
      })
      .from(leads)
      .leftJoin(users, eq(users.id, leads.assignedTo))
      .where(eq(leads.id, id));
    return row ? toRow(row) : null;
  });
}

export async function updateLeadStatus(firmId: string, id: string, status: "new" | "qualified" | "quoted" | "won" | "lost", reason?: string): Promise<LeadRow | null> {
  return withFirm(firmId, async (tx) => {
    const [existing] = await tx.select().from(leads).where(eq(leads.id, id));
    if (!existing) return null;
    const qualifiedAt = status === "qualified" && !existing.qualifiedAt ? new Date() : existing.qualifiedAt;
    await tx.update(leads).set({ status, qualifiedAt, updatedAt: new Date() }).where(eq(leads.id, id));
    await tx.insert(events).values({
      firmId,
      name: "lead.status_changed",
      subjectType: "lead",
      subjectId: id,
      payload: { from: existing.status, to: status, reason: reason ?? null },
    });
    return getLeadInTx(tx, id);
  });
}

export async function assignLead(firmId: string, id: string, userId: string): Promise<LeadRow | null> {
  return withFirm(firmId, async (tx) => {
    const [existing] = await tx.select().from(leads).where(eq(leads.id, id));
    if (!existing) return null;
    await tx.update(leads).set({ assignedTo: userId, updatedAt: new Date() }).where(eq(leads.id, id));
    await tx.insert(events).values({
      firmId,
      name: "lead.assigned",
      subjectType: "lead",
      subjectId: id,
      payload: { assignedTo: userId, previous: existing.assignedTo },
    });
    return getLeadInTx(tx, id);
  });
}

export async function listFirmUsers(firmId: string) {
  return withFirm(firmId, async (tx) => {
    return tx.select({ id: users.id, name: users.name }).from(users).orderBy(users.name);
  });
}

async function getLeadInTx(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], id: string): Promise<LeadRow | null> {
  const [row] = await tx
    .select({
      id: leads.id,
      createdAt: leads.createdAt,
      status: leads.status,
      propertyCategory: leads.propertyCategory,
      hdbSubtype: leads.hdbSubtype,
      hdbRoomType: leads.hdbRoomType,
      floorAreaSqft: leads.floorAreaSqft,
      tenure: leads.tenure,
      conservationStatus: leads.conservationStatus,
      strataManaged: leads.strataManaged,
      assignedTo: leads.assignedTo,
      assignedToName: users.name,
      rawInput: leads.rawInput,
      timeline: leads.timeline,
      budgetBandMinCents: leads.budgetBandMinCents,
    })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.assignedTo))
    .where(eq(leads.id, id));
  return row ? toRow(row) : null;
}

function toRow(r: {
  id: string;
  createdAt: Date;
  status: string;
  propertyCategory: string;
  hdbSubtype: string;
  hdbRoomType: string;
  floorAreaSqft: number | null;
  tenure: string;
  conservationStatus: boolean;
  strataManaged: boolean;
  assignedTo: string | null;
  assignedToName: string | null;
  rawInput: unknown;
  timeline: string | null;
  budgetBandMinCents: number | null;
}): LeadRow {
  const raw = (r.rawInput ?? {}) as Record<string, unknown>;
  const band =
    r.budgetBandMinCents === null ? null :
    r.budgetBandMinCents === 0 ? "<30k" :
    r.budgetBandMinCents === 3_000_000 ? "30-60k" :
    r.budgetBandMinCents === 6_000_000 ? "60-100k" :
    "100k+";
  const cat = r.propertyCategory as PropertyCategory;
  return {
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    status: r.status as LeadRow["status"],
    propertyType: legacyPropertyType(cat),
    propertyCategory: cat,
    hdbSubtype: r.hdbSubtype,
    hdbRoomType: r.hdbRoomType,
    floorAreaSqft: r.floorAreaSqft,
    tenure: r.tenure,
    conservationStatus: r.conservationStatus,
    strataManaged: r.strataManaged,
    name: typeof raw.name === "string" ? raw.name : "",
    email: typeof raw.email === "string" ? raw.email : "",
    phone: typeof raw.phone === "string" ? raw.phone : "",
    budgetBand: band,
    timeline: r.timeline,
    assignedTo: r.assignedTo,
    assignedToName: r.assignedToName,
    rawInput: raw,
    pdpaConsentAt: typeof raw.pdpaConsentAt === "string" ? raw.pdpaConsentAt : null,
  };
}
