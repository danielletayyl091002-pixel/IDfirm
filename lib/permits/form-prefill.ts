/**
 * Pure form prefill. Maps known field keys (defined by templates) to values
 * pulled from the project / firm / client. Returns the jsonb shape:
 *   { values: { ... }, autofilled: { ...keysSetByPrefill: true } }
 *
 * Per-field auto-vs-edited tracking lives in the `autofilled` map: when the
 * UI saves a manual edit it removes the key from `autofilled`. This shape
 * round-trips through form_data on permits.
 */

import type { PermitType } from "@/lib/db/schema";

export type PrefillProject = {
  name: string;
  propertyAddress: string | null;
  startDate: string | null;
  targetCompletionDate: string | null;
};
export type PrefillFirm = { name: string; uen: string | null };
export type PrefillClient = { name: string; address: string | null };

export type FormFieldDefinition = {
  key: string;
  label: string;
  type: "text" | "textarea" | "date" | "number";
  required?: boolean;
};

export type FormData = {
  values: Record<string, string | number | null>;
  autofilled: Record<string, true>;
};

/**
 * Compute initial form_data given a template + project + firm + client.
 * Only fills fields the template defines and only when we have a sensible
 * value to write. Caller persists as-is on permit.form_data.
 */
export function prefillFormData(
  permit_type: PermitType,
  fieldDefinitions: FormFieldDefinition[],
  project: PrefillProject,
  firm: PrefillFirm,
  client: PrefillClient,
): FormData {
  const values: Record<string, string | number | null> = {};
  const autofilled: Record<string, true> = {};

  function set(key: string, val: string | number | null | undefined) {
    if (val === undefined || val === null || val === "") return;
    values[key] = val;
    autofilled[key] = true;
  }

  for (const f of fieldDefinitions) {
    switch (f.key) {
      case "applicant_name":
      case "owner_name":
        set(f.key, client.name);
        break;
      case "property_address":
        set(f.key, project.propertyAddress ?? client.address ?? null);
        break;
      case "qp_name":
        set(f.key, firm.name);
        break;
      case "start_date":
        set(f.key, project.startDate);
        break;
      case "end_date":
        set(f.key, project.targetCompletionDate);
        break;
      default:
        break;
    }
  }
  void permit_type;
  return { values, autofilled };
}

/** Render a markdown template by interpolating {{key}} from values map. */
export function renderMarkdownTemplate(
  template: string,
  values: Record<string, string | number | null>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) => {
    const v = values[key];
    if (v === undefined || v === null || v === "") return `_(not provided)_`;
    return String(v);
  });
}
