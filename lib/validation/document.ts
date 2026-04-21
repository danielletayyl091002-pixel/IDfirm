import { z } from "zod";

export const DOC_TYPES = [
  "quote_pdf", "vendor_catalog", "site_photo", "contract_pdf",
  "whatsapp_media", "permit", "receipt", "supplier_invoice_pdf", "other",
] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const SOURCE_CHANNELS = ["email", "whatsapp", "upload", "drive", "api"] as const;

export const DocumentUploadSchema = z.object({
  docType: z.enum(DOC_TYPES),
  sourceChannel: z.enum(SOURCE_CHANNELS).default("upload"),
  originalFilename: z.string().min(1).max(260),
  mimeType: z.string().min(1).max(100),
  sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
  notes: z.string().max(2000).optional().default(""),
  association: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("none") }),
    z.object({ kind: z.literal("project"),          id: z.string().uuid() }),
    z.object({ kind: z.literal("vendor"),           id: z.string().uuid() }),
    z.object({ kind: z.literal("client"),           id: z.string().uuid() }),
    z.object({ kind: z.literal("quote"),            id: z.string().uuid() }),
    z.object({ kind: z.literal("supplier_invoice"), id: z.string().uuid() }),
  ]).default({ kind: "none" }),
});
export type DocumentUploadInput = z.infer<typeof DocumentUploadSchema>;

export const DocumentExtractedDataSchema = z.object({
  classifierResult: z.record(z.string(), z.unknown()).default({}),
  extractedData: z.record(z.string(), z.unknown()).default({}),
});
export type DocumentExtractedDataInput = z.infer<typeof DocumentExtractedDataSchema>;

export const DocumentRoutingSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("clear") }),
  z.object({ kind: z.literal("project"),          id: z.string().uuid() }),
  z.object({ kind: z.literal("vendor"),           id: z.string().uuid() }),
  z.object({ kind: z.literal("client"),           id: z.string().uuid() }),
  z.object({ kind: z.literal("quote"),            id: z.string().uuid() }),
  z.object({ kind: z.literal("supplier_invoice"), id: z.string().uuid() }),
]);

/** Doc type → allowed association kinds. Used to gate the UI + server. */
export const ALLOWED_ASSOCIATIONS: Record<DocType, ("none" | "project" | "vendor" | "client" | "quote" | "supplier_invoice")[]> = {
  quote_pdf:             ["none", "quote", "client", "project"],
  vendor_catalog:        ["none", "vendor"],
  site_photo:            ["none", "project"],
  contract_pdf:          ["none", "quote", "client", "project"],
  whatsapp_media:        ["none", "client", "project"],
  permit:                ["none", "project"],
  receipt:               ["none", "vendor", "supplier_invoice", "project"],
  supplier_invoice_pdf:  ["none", "supplier_invoice", "vendor"],
  other:                 ["none", "project", "vendor", "client", "quote", "supplier_invoice"],
};
