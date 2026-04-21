import { z } from "zod";

export const VendorInputSchema = z.object({
  name: z.string().min(1).max(200),
  uen: z.string().max(30).nullable().optional().default(null),
  gstRegistered: z.boolean().default(false),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(30),
  contactEmail: z.string().email().max(200).nullable().optional().default(null),
  xeroContactId: z.string().max(120).nullable().optional().default(null),
  bankAccount: z.string().max(500).nullable().optional().default(null), // dev plaintext, envelope-encrypt Phase 3
});
export type VendorInput = z.infer<typeof VendorInputSchema>;

export const VendorRowSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  uen: z.string().nullable(),
  gstRegistered: z.boolean(),
  paymentTermsDays: z.number().int(),
  contactEmail: z.string().nullable(),
  xeroContactId: z.string().nullable(),
  bankAccount: z.string().nullable(),
  createdAt: z.string(),
});
export type VendorRow = z.infer<typeof VendorRowSchema>;
