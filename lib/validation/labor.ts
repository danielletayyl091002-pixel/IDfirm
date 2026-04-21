import { z } from "zod";
import { sgdStringToCents } from "@/lib/utils";

export const LABOR_TRADES = [
  "carpentry",
  "tiling",
  "painting",
  "electrical",
  "plumbing",
  "flooring",
  "general",
] as const;
export const LABOR_UNITS = ["per_sqft", "per_day", "lump_sum"] as const;

const sgdAmount = z
  .union([z.string(), z.number()])
  .transform((v, ctx) => {
    const cents = typeof v === "number" ? Math.round(v * 100) : sgdStringToCents(v);
    if (cents === null || !Number.isFinite(cents)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Must be SGD decimal with up to 2 places" });
      return z.NEVER;
    }
    if (cents < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Must be non-negative" });
      return z.NEVER;
    }
    return cents;
  });

export const LaborInputSchema = z.object({
  trade: z.enum(LABOR_TRADES),
  rateSgd: sgdAmount,
  unit: z.enum(LABOR_UNITS),
});
export type LaborInput = z.infer<typeof LaborInputSchema>;

export const LaborRowSchema = z.object({
  id: z.string().uuid(),
  trade: z.string(),
  rateCents: z.number().int(),
  unit: z.enum(LABOR_UNITS),
  createdAt: z.string(),
});
export type LaborRow = z.infer<typeof LaborRowSchema>;
