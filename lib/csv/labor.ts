import Papa from "papaparse";
import { LaborInputSchema, LABOR_TRADES, LABOR_UNITS, type LaborInput, type LaborRow } from "@/lib/validation/labor";
import { centsToSgd } from "@/lib/utils";
import type { CsvParseResult } from "./materials";

export const LABOR_CSV_HEADERS = ["trade", "rate_sgd", "unit"] as const;

export function parseLaborCsv(text: string): CsvParseResult<LaborInput> {
  const parsed = Papa.parse<Record<string, string>>(text.trim(), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
  });

  const rows: LaborInput[] = [];
  const errors: { row: number; message: string }[] = [];

  parsed.data.forEach((raw, i) => {
    const rowNum = i + 2;
    const candidate = {
      trade: (raw.trade ?? "").trim().toLowerCase(),
      rateSgd: (raw.rate_sgd ?? "").trim(),
      unit: (raw.unit ?? "").trim(),
    };
    if (!LABOR_TRADES.includes(candidate.trade as (typeof LABOR_TRADES)[number])) {
      errors.push({ row: rowNum, message: `trade: must be one of ${LABOR_TRADES.join(", ")}` });
      return;
    }
    if (!LABOR_UNITS.includes(candidate.unit as (typeof LABOR_UNITS)[number])) {
      errors.push({ row: rowNum, message: `unit: must be one of ${LABOR_UNITS.join(", ")}` });
      return;
    }
    const result = LaborInputSchema.safeParse(candidate);
    if (!result.success) {
      errors.push({ row: rowNum, message: result.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ") });
    } else {
      rows.push(result.data);
    }
  });

  return { rows, errors };
}

export function serializeLaborCsv(rows: LaborRow[]): string {
  return Papa.unparse(
    rows.map((r) => ({
      trade: r.trade,
      rate_sgd: centsToSgd(r.rateCents),
      unit: r.unit,
    })),
    { columns: [...LABOR_CSV_HEADERS] },
  );
}
