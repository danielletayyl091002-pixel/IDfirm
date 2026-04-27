/**
 * Slice 3D.1.5 — `detectAndCreatePermits`. Split out of permits.ts to keep
 * the main query module under the 300-line cap.
 */

import { and, eq, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  permits, permitEvents, permitRequirements, propertyAttributeRules,
  projects, quoteLineItems, quotes,
  type PermitType, type PropertyCategory, type HdbSubtype, type HdbRoomType,
} from "@/lib/db/schema";
import {
  detectRequiredPermitsStructured,
  type PermitRequirementRule, type PropertyAttributeRule,
} from "@/lib/permits/detector";

export async function detectAndCreatePermits(
  firmId: string,
  projectId: string,
  actorUserId: string | null,
): Promise<{ created: number; alreadyExisting: number; detected: number }> {
  return withFirm(firmId, async (tx) => {
    const [proj] = await tx.select().from(projects).where(eq(projects.id, projectId));
    if (!proj) return { created: 0, alreadyExisting: 0, detected: 0 };

    let scopeText: string | null = proj.name;
    if (proj.leadId) {
      const leadRows = (await tx.execute(
        dsql`SELECT scope_summary AS ss FROM leads WHERE id = ${proj.leadId}`,
      )) as unknown as { ss: string | null }[];
      scopeText = leadRows[0]?.ss ?? proj.name;
    }

    const lineItems = await tx.select({ category: quoteLineItems.category, description: quoteLineItems.description })
      .from(quoteLineItems)
      .innerJoin(quotes, eq(quotes.id, quoteLineItems.quoteId))
      .where(eq(quotes.projectId, projectId))
      .limit(200);

    const ruleRows = await tx.select().from(permitRequirements).where(eq(permitRequirements.isActive, true));
    const rules: PermitRequirementRule[] = ruleRows.map((r) => ({
      id: r.id,
      propertyType: r.propertyType,
      permitType: r.permitType as PermitType,
      scopeKeywords: r.scopeKeywords as string[],
      rationale: r.rationale,
      leadTimeDays: r.leadTimeDays,
      isActive: r.isActive,
    }));

    const attrRows = await tx.select().from(propertyAttributeRules).where(eq(propertyAttributeRules.active, true));
    const attrRules: PropertyAttributeRule[] = attrRows.map((r) => ({
      id: r.id,
      propertyCategory: r.propertyCategory as PropertyCategory,
      hdbSubtype: r.hdbSubtype as HdbSubtype | null,
      hdbRoomType: r.hdbRoomType as HdbRoomType | null,
      triggersPermitType: r.triggersPermitType as PermitType | null,
      requiresMcstApproval: r.requiresMcstApproval,
      requiresUraApproval: r.requiresUraApproval,
      structuralChangeLeadTimeDays: r.structuralChangeLeadTimeDays,
      notes: r.notes,
      active: r.active,
    }));

    const { permits: detected, advisories } = detectRequiredPermitsStructured(
      {
        propertyCategory: proj.propertyCategory as PropertyCategory,
        hdbSubtype: proj.hdbSubtype as HdbSubtype,
        hdbRoomType: proj.hdbRoomType as HdbRoomType,
        conservationStatus: proj.conservationStatus,
        strataManaged: proj.strataManaged,
        floorAreaSqft: proj.floorAreaSqft,
        mopStatus: proj.mopStatus,
        scopeSummary: scopeText,
        lineItems,
      },
      rules,
      attrRules,
    );

    let created = 0;
    let alreadyExisting = 0;
    for (const d of detected) {
      const [existing] = await tx.select({ id: permits.id }).from(permits)
        .where(and(eq(permits.projectId, projectId), eq(permits.permitType, d.permitType)));
      if (existing) { alreadyExisting++; continue; }
      const [row] = await tx.insert(permits).values({
        firmId, projectId,
        permitType: d.permitType,
        status: "required_not_started",
        rationale: d.rationale,
        leadTimeDays: d.leadTimeDays,
        triggeringScopeItems: d.triggeringScopeItems,
        createdByUserId: actorUserId,
      }).returning({ id: permits.id });
      created++;
      await tx.insert(permitEvents).values({
        firmId, permitId: row!.id, eventType: "detected",
        actorUserId,
        payload: { rationale: d.rationale, triggers: d.triggeringScopeItems },
      });
    }

    if (advisories.length > 0) {
      await tx.update(projects)
        .set({ permitAdvisories: advisories, updatedAt: new Date() })
        .where(eq(projects.id, projectId));
    }
    return { created, alreadyExisting, detected: detected.length };
  });
}
