import Papa from "papaparse";
import { MaterialInputSchema, type MaterialInput, type MaterialRow } from "@/lib/validation/material";
import { centsToSgd } from "@/lib/utils";

export const MATERIAL_CSV_HEADERS = [
  "category",
  "sku",
  "description",
  "unit",
  "unit_cost_sgd",
  "markup_pct",
  "vendor",
  "lead_time_days",
  "hdb_approved",
  "tags",
] as const;

export type CsvParseResult<T> = {
  rows: T[];
  errors: { row: number; message: string }[];
};

export function parseMaterialsCsv(text: string): CsvParseResult<MaterialInput> {
  const parsed = Papa.parse<Record<string, string>>(text.trim(), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
  });

  const rows: MaterialInput[] = [];
  const errors: { row: number; message: string }[] = [];

  parsed.data.forEach((raw, i) => {
    const rowNum = i + 2; // header is row 1
    const candidate = {
      category: (raw.category ?? "").trim(),
      sku: (raw.sku ?? "").trim() || null,
      description: (raw.description ?? "").trim(),
      unit: (raw.unit ?? "").trim(),
      unitCostSgd: (raw.unit_cost_sgd ?? "").trim(),
      markupPctBps: raw.markup_pct
        ? Math.round(Number(String(raw.markup_pct).replace("%", "").trim()) * 100)
        : 3000,
      vendor: (raw.vendor ?? "").trim() || null,
      leadTimeDays: raw.lead_time_days ? Number(String(raw.lead_time_days).trim()) : null,
      hdbApproved: ["true", "yes", "1", "y"].includes((raw.hdb_approved ?? "").trim().toLowerCase()),
      tags: (raw.tags ?? "")
        .split("|")
        .map((t) => t.trim())
        .filter(Boolean),
    };
    const result = MaterialInputSchema.safeParse(candidate);
    if (!result.success) {
      errors.push({ row: rowNum, message: result.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ") });
    } else {
      rows.push(result.data);
    }
  });

  return { rows, errors };
}

export function serializeMaterialsCsv(rows: MaterialRow[]): string {
  return Papa.unparse(
    rows.map((r) => ({
      category: r.category,
      sku: r.sku ?? "",
      description: r.description,
      unit: r.unit,
      unit_cost_sgd: centsToSgd(r.unitCostCents),
      markup_pct: (r.markupPctBps / 100).toFixed(2),
      vendor: r.vendor ?? "",
      lead_time_days: r.leadTimeDays ?? "",
      hdb_approved: r.hdbApproved ? "true" : "false",
      tags: r.tags.join("|"),
    })),
    { columns: [...MATERIAL_CSV_HEADERS] },
  );
}
