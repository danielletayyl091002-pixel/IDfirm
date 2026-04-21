/**
 * Document ingestion verification. MODE_A works without API keys.
 *
 * Covers:
 *   1-2   Upload + signed URL generation (firm_id scoped, TTL)
 *   3-5   RLS: Firm A sees, Firm B doesn't see; Firm B signed-URL rejected
 *   6     Upload type='supplier_invoice_pdf' auto-links supplier_invoices.source_document_id
 *   7     Manual extracted_data update round-trips
 *   8     Route to project → single association populated
 *   9     CHECK constraint rejects two associations at once
 *   10    Soft delete excludes from default list
 *   11-12 Classifier + extractor stubs return missing_api_key
 *   13    Storage abstraction: both providers conform to interface
 *   14    document.viewed event emission
 */

import "dotenv/config";
import { eq, and, inArray } from "drizzle-orm";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { withFirm, db } from "@/lib/db/client";
import {
  documents, events, supplierInvoices, projects, vendors, clients, quotes,
} from "@/lib/db/schema";
import {
  uploadDocument, listDocuments, getDocument, routeDocument,
  updateExtractedData, softDeleteDocument, recordDocumentView,
} from "@/lib/db/queries/documents";
import { getStorage } from "@/lib/storage";
import { diskStorage } from "@/lib/storage/disk";
import { supabaseStorage } from "@/lib/storage/supabase";
import type { StorageProvider } from "@/lib/storage/types";
import { runDocumentClassifier } from "@/lib/agents/document-classifier";
import { runDocumentExtractor } from "@/lib/agents/document-extractor";
import { createSupplierInvoice } from "@/lib/db/queries/supplier-invoices";
import { createVendor } from "@/lib/db/queries/vendors";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function makeTestPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 300]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("verify-documents test doc", { x: 40, y: 240, size: 14, font });
  page.drawText(new Date().toISOString(), { x: 40, y: 210, size: 10, font });
  return Buffer.from(await pdf.save());
}

async function getAnyProjectId(firmId: string): Promise<string> {
  const rows = await withFirm(firmId, (tx) => tx.select({ id: projects.id }).from(projects));
  if (rows[0]) return rows[0].id;
  // Previous verify scripts may have cleaned the default project — create one.
  return withFirm(firmId, async (tx) => {
    const [c] = await tx.insert(clients).values({ firmId, name: "Doc Verify Client" }).returning();
    const [p] = await tx.insert(projects).values({ firmId, clientId: c!.id, name: "Doc Verify Project" }).returning();
    return p!.id;
  });
}

async function main() {
  console.log("\n=== Document ingestion verification — MODE_A ===\n");

  // ---------- [13] Storage abstraction shape (do this first; no DB needed) ----------
  console.log("[13] Storage providers conform to StorageProvider interface");
  const ifaceMethods = ["name", "uploadFile", "getSignedUrl", "readFile", "deleteFile"] as const;
  const allMethodsOn = (p: StorageProvider) => ifaceMethods.every((k) => k in (p as unknown as Record<string, unknown>));
  check(allMethodsOn(diskStorage) && diskStorage.name === "disk", "diskStorage conforms");
  check(allMethodsOn(supabaseStorage) && supabaseStorage.name === "supabase", "supabaseStorage conforms");

  // ---------- [1] Upload a test PDF ----------
  console.log("\n[1] Upload PDF as Firm A");
  const pdfBuf = await makeTestPdf();
  const up = await uploadDocument(FIRM_A, {
    buffer: pdfBuf,
    input: {
      docType: "other", sourceChannel: "upload",
      originalFilename: "verify.pdf",
      mimeType: "application/pdf",
      sizeBytes: pdfBuf.length,
      notes: "probe",
      association: { kind: "none" },
    },
  });
  check(!!up.id, `document row created (${up.id})`);
  const doc = await getDocument(FIRM_A, up.id);
  check(doc?.mimeType === "application/pdf" && doc.sizeBytes === pdfBuf.length && typeof doc.sha256 === "string", "mime + size + sha256 populated");

  // ---------- [2] Signed URL ----------
  console.log("\n[2] Signed URL contains firm path segment + expiresAt in future");
  const signed = await getStorage().getSignedUrl(FIRM_A, up.storagePath, 300);
  check(signed !== null, "signed URL generated");
  check(signed !== null && signed.url.includes(encodeURIComponent(FIRM_A).slice(0, 8)), "URL encodes storage path");
  check(signed !== null && signed.expiresAt.getTime() > Date.now(), "expiresAt in future");

  // ---------- [3][4] RLS: Firm A sees, Firm B doesn't ----------
  console.log("\n[3] Firm A list contains doc");
  const aList = await listDocuments(FIRM_A);
  check(aList.some((r) => r.id === up.id), "Firm A list has new doc");

  console.log("\n[4] Firm B list does not contain Firm A's doc");
  const bList = await listDocuments(FIRM_B);
  check(!bList.some((r) => r.id === up.id), "Firm B list does not include Firm A's doc");

  // ---------- [5] Firm B signed URL for A's path → rejected ----------
  console.log("\n[5] Firm B cannot getSignedUrl for Firm A's storagePath");
  const bSigned = await getStorage().getSignedUrl(FIRM_B, up.storagePath, 300);
  check(bSigned === null, "Firm B signed URL rejected");

  // ---------- [6] supplier_invoice_pdf auto-links source_document_id ----------
  console.log("\n[6] Upload supplier_invoice_pdf with association auto-links supplier_invoices.source_document_id");
  const vendor = await createVendor(FIRM_A, {
    name: "Doc Verify Vendor", uen: null, gstRegistered: false,
    paymentTermsDays: 30, contactEmail: null, xeroContactId: null, bankAccount: null,
  });
  const si = await createSupplierInvoice(FIRM_A, {
    vendorId: vendor.id, poId: null,
    invoiceNumber: "DOC-VERIFY-001", invoiceDate: new Date(),
    totalCents: 109_000, gstCents: 9_000,
    sourceDocumentId: null,
    lines: [{ description: "x", qty: 1, unit: "lot", unitPriceCents: 100_000, totalCents: 100_000 }],
  });
  const siDoc = await uploadDocument(FIRM_A, {
    buffer: pdfBuf,
    input: {
      docType: "supplier_invoice_pdf", sourceChannel: "upload",
      originalFilename: "supplier-invoice.pdf",
      mimeType: "application/pdf",
      sizeBytes: pdfBuf.length,
      notes: "",
      association: { kind: "supplier_invoice", id: si.id },
    },
  });
  const [siAfter] = await withFirm(FIRM_A, (tx) => tx.select().from(supplierInvoices).where(eq(supplierInvoices.id, si.id)));
  check(siAfter?.sourceDocumentId === siDoc.id, "supplier_invoices.source_document_id == new document id");

  // ---------- [7] Manual extracted_data update ----------
  console.log("\n[7] updateExtractedData round-trips + flags manual source");
  await updateExtractedData(FIRM_A, up.id, {
    classifierResult: { doc_type: "other", verified: true },
    extractedData: { memo: "verify update" },
  });
  const after = await getDocument(FIRM_A, up.id);
  check(after?.extractedDataSource === "manual", "extracted_data_source=manual");
  check((after?.extractedData as Record<string, unknown>)?.memo === "verify update", "extractedData round-trips");

  // ---------- [8] Route to project: single association set ----------
  console.log("\n[8] Route to project → single associated_project_id");
  const projectId = await getAnyProjectId(FIRM_A);
  await routeDocument(FIRM_A, up.id, { kind: "project", id: projectId });
  const afterRoute = await getDocument(FIRM_A, up.id);
  check(afterRoute?.associatedProjectId === projectId, "associated_project_id set");
  check(
    afterRoute?.associatedVendorId === null && afterRoute?.associatedClientId === null &&
    afterRoute?.associatedQuoteId === null && afterRoute?.associatedSupplierInvoiceId === null,
    "only one association populated",
  );
  check(afterRoute?.routingStatus === "routed", "routing_status=routed");

  // ---------- [9] CHECK constraint rejects two associations at once ----------
  console.log("\n[9] Attempting to set two associations directly → CHECK rejects");
  let twoAssocFailed = false;
  try {
    await withFirm(FIRM_A, (tx) =>
      tx.update(documents).set({
        associatedProjectId: projectId, associatedVendorId: vendor.id,
      }).where(eq(documents.id, up.id)),
    );
  } catch (e) {
    twoAssocFailed = /documents_single_association|check constraint/i.test(String(e));
  }
  check(twoAssocFailed, "CHECK constraint blocked dual-association update");

  // ---------- [10] Soft delete ----------
  console.log("\n[10] Soft delete excludes from default list, included with showDeleted");
  await softDeleteDocument(FIRM_A, up.id, null);
  const listDefault = await listDocuments(FIRM_A);
  const listAll = await listDocuments(FIRM_A, { includeDeleted: true });
  check(!listDefault.some((r) => r.id === up.id), "default list excludes deleted");
  check(listAll.some((r) => r.id === up.id), "includeDeleted list contains it");

  // ---------- [11][12] Agent stubs ----------
  console.log("\n[11] document-classifier stub returns missing_api_key without key");
  const cls = await runDocumentClassifier({
    firmId: FIRM_A, documentId: up.id,
    mimeType: "application/pdf", filename: "verify.pdf",
  });
  check(!cls.ok && (cls.code === "missing_api_key" || cls.code === "not_implemented"),
        `classifier code=${!cls.ok ? cls.code : "ok"}`);

  console.log("\n[12] document-extractor stub returns missing_api_key without key");
  const ext = await runDocumentExtractor({ firmId: FIRM_A, documentId: up.id, docType: "other" });
  check(!ext.ok && (ext.code === "missing_api_key" || ext.code === "not_implemented"),
        `extractor code=${!ext.ok ? ext.code : "ok"}`);

  // ---------- [14] document.viewed event on load ----------
  console.log("\n[14] recordDocumentView emits document.viewed event");
  await recordDocumentView(FIRM_A, up.id, null, "127.0.0.1");
  const viewedEvents = await withFirm(FIRM_A, (tx) =>
    tx.select().from(events).where(and(eq(events.subjectId, up.id), eq(events.name, "document.viewed"))),
  );
  check(viewedEvents.length >= 1, `document.viewed event present (n=${viewedEvents.length})`);

  // ---------- cleanup ----------
  await withFirm(FIRM_A, async (tx) => {
    await tx.delete(events).where(inArray(events.subjectId, [up.id, siDoc.id]));
    await tx.delete(documents).where(inArray(documents.id, [up.id, siDoc.id]));
    await tx.delete(supplierInvoices).where(eq(supplierInvoices.id, si.id));
    await tx.delete(vendors).where(eq(vendors.id, vendor.id));
  });

  console.log(`\n${failures.length} failure(s)`);
  if (failures.length > 0) { for (const f of failures) console.error(` - ${f}`); process.exit(1); }
  console.log("All document-ingestion assertions passed.");
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(2); });

void clients; void quotes; void db;
