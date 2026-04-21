import { z } from "zod";
import { sgdStringToCents } from "@/lib/utils";

export const MATERIAL_CATEGORIES = [
  "tiling",
  "carpentry",
  "flooring",
  "lighting",
  "appliances",
  "painting",
  "electrical",
  "plumbing",
  "general",
] as const;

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

export const MaterialInputSchema = z.object({
  category: z.string().min(1).max(40),
  sku: z.string().max(64).optional().nullable(),
  description: z.string().min(1).max(500),
  unit: z.string().min(1).max(32),
  unitCostSgd: sgdAmount,
  markupPctBps: z.coerce.number().int().min(0).max(50_000),
  vendor: z.string().max(200).optional().nullable(),
  leadTimeDays: z.coerce.number().int().min(0).max(365).optional().nullable(),
  hdbApproved: z.boolean().default(false),
  tags: z.array(z.string().min(1).max(40)).max(20).default([]),
});
export type MaterialInput = z.infer<typeof MaterialInputSchema>;

export const MaterialRowSchema = z.object({
  id: z.string().uuid(),
  category: z.string(),
  sku: z.string().nullable(),
  description: z.string(),
  unit: z.string(),
  unitCostCents: z.number().int(),
  markupPctBps: z.number().int(),
  vendor: z.string().nullable(),
  leadTimeDays: z.number().int().nullable(),
  hdbApproved: z.boolean(),
  tags: z.array(z.string()),
  createdAt: z.string(),
});
export type MaterialRow = z.infer<typeof MaterialRowSchema>;
