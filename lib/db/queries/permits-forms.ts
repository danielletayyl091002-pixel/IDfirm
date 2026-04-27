import { and, desc, eq } from "drizzle-orm";
import { withFirm, db } from "@/lib/db/client";
import {
  permits, permitEvents, permitFormTemplates,
  projects, firms, clients,
  type PermitType,
} from "@/lib/db/schema";
import { prefillFormData, type FormFieldDefinition } from "@/lib/permits/form-prefill";

/**
 * Form / template attach + per-field write split out of permits.ts to keep
 * each file under the 300-line cap.
 */

export async function attachFormTemplate(
  firmId: string, permitId: string, actorUserId: string | null,
): Promise<{ ok: true; templateId: string } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(permits).where(eq(permits.id, permitId));
    if (!row) return { ok: false as const, error: "not_found" };

    const [tpl] = await tx.select().from(permitFormTemplates).where(and(
      eq(permitFormTemplates.permitType, row.permitType),
      eq(permitFormTemplates.isActive, true),
    )).orderBy(desc(permitFormTemplates.createdAt)).limit(1);
    if (!tpl) return { ok: false as const, error: "no_template" };

    const [proj] = await tx.select({
      name: projects.name, propertyAddress: projects.propertyAddress,
      startDate: projects.startDate, targetCompletionDate: projects.targetCompletionDate,
      clientId: projects.clientId,
    }).from(projects).where(eq(projects.id, row.projectId));
    const [cli] = proj ? await tx.select({ name: clients.name, address: clients.address })
      .from(clients).where(eq(clients.id, proj.clientId)) : [];
    const [fm] = await tx.select({ name: firms.name, uen: firms.uen }).from(firms).where(eq(firms.id, firmId));

    const fd = prefillFormData(
      row.permitType as PermitType,
      tpl.fieldDefinitions as FormFieldDefinition[],
      proj ?? { name: "", propertyAddress: null, startDate: null, targetCompletionDate: null },
      fm ?? { name: "", uen: null },
      cli ?? { name: "", address: null },
    );

    await tx.update(permits).set({
      formTemplateId: tpl.id, formData: fd, updatedAt: new Date(),
    }).where(eq(permits.id, permitId));
    await tx.insert(permitEvents).values({
      firmId, permitId, eventType: "field_updated", actorUserId,
      payload: { templateId: tpl.id, prefillKeys: Object.keys(fd.autofilled) },
    });
    return { ok: true as const, templateId: tpl.id };
  });
}

export async function updateFormField(
  firmId: string, permitId: string, fieldKey: string,
  value: string | number | null, actorUserId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withFirm(firmId, async (tx) => {
    const [row] = await tx.select().from(permits).where(eq(permits.id, permitId));
    if (!row) return { ok: false as const, error: "not_found" };
    const fd = (row.formData ?? { values: {}, autofilled: {} }) as { values: Record<string, unknown>; autofilled: Record<string, true> };
    fd.values = { ...fd.values, [fieldKey]: value };
    if (fd.autofilled[fieldKey]) {
      const next = { ...fd.autofilled };
      delete next[fieldKey];
      fd.autofilled = next;
    }
    await tx.update(permits).set({ formData: fd, updatedAt: new Date() }).where(eq(permits.id, permitId));
    await tx.insert(permitEvents).values({
      firmId, permitId, eventType: "field_updated", actorUserId,
      payload: { fieldKey, value },
    });
    return { ok: true as const };
  });
}

export async function listAvailableTemplates(): Promise<{ id: string; permitType: PermitType; version: string }[]> {
  const rows = await db.select({
    id: permitFormTemplates.id,
    permitType: permitFormTemplates.permitType,
    version: permitFormTemplates.version,
  }).from(permitFormTemplates).where(eq(permitFormTemplates.isActive, true));
  return rows.map((r) => ({ id: r.id, permitType: r.permitType as PermitType, version: r.version }));
}
