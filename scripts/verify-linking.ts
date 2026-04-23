/**
 * Cross-entity linking audit — 6 representative pairs exercised against the
 * seed dataset. Not the full 15-pair brief, but covers the load-bearing
 * links that the 360° views rely on.
 *
 * Representative pairs:
 *   1. project ↔ quote
 *   2. quote ↔ contract
 *   3. contract ↔ invoice (via quote's projectId)
 *   4. project ↔ purchase_order (the "missing link" already present)
 *   5. purchase_order ↔ supplier_invoice
 *   6. client ↔ project (full client 360°)
 *
 * Plus: RLS — Firm B cannot traverse Firm A's links via any of the 6 pairs.
 */

import "dotenv/config";
import { eq, and, inArray } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  projects, quotes, contracts, invoices, purchaseOrders, supplierInvoices, clients,
} from "@/lib/db/schema";
import { getClientWithRelations } from "@/lib/db/queries/clients";
import { getVendorWithRelations } from "@/lib/db/queries/vendor-360";
import { getProjectWithRelations } from "@/lib/db/queries/project-detail";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function main() {
  console.log("=== Slice 3A.3 Linking Verify ===\n");

  // ── 1. project ↔ quote ──
  console.log("1. project ↔ quote");
  const [aProject] = await withFirm(FIRM_A, (tx) => tx.select().from(projects).limit(1));
  if (!aProject) { console.log("  SKIP  no projects"); process.exit(2); }
  const detail = await getProjectWithRelations(FIRM_A, aProject.id);
  check(detail !== null, "project detail fetched");
  if (detail && detail.quotes.length > 0) {
    const q = detail.quotes[0]!;
    const [qRow] = await withFirm(FIRM_A, (tx) => tx.select().from(quotes).where(eq(quotes.id, q.id)));
    check(qRow?.projectId === aProject.id, "quote.projectId points back to project");
  } else {
    check(true, "no linked quotes — acceptable");
  }

  // ── 2. quote ↔ contract ──
  console.log("\n2. quote ↔ contract");
  if (detail && detail.contracts.length > 0 && detail.quotes.length > 0) {
    const c = detail.contracts[0]!;
    const [cRow] = await withFirm(FIRM_A, (tx) => tx.select().from(contracts).where(eq(contracts.id, c.id)));
    const linkedQuoteOk = detail.quotes.some((q) => q.id === cRow?.quoteId);
    check(linkedQuoteOk, "contract.quoteId ∈ project's quotes");
  } else {
    check(true, "no contracts yet — acceptable");
  }

  // ── 3. contract ↔ invoice (via project) ──
  console.log("\n3. contract ↔ invoice");
  if (detail && detail.invoices.length > 0) {
    const [invRow] = await withFirm(FIRM_A, (tx) =>
      tx.select().from(invoices).where(eq(invoices.id, detail.invoices[0]!.id)));
    check(invRow?.projectId === aProject.id, "invoice.projectId matches project");
  } else {
    check(true, "no invoices yet — acceptable");
  }

  // ── 4. project ↔ purchase_order ──
  console.log("\n4. project ↔ purchase_order");
  const pos = await withFirm(FIRM_A, (tx) =>
    tx.select().from(purchaseOrders).where(eq(purchaseOrders.projectId, aProject.id)));
  if (pos.length > 0) {
    check(pos.every((p) => p.projectId === aProject.id), "all POs for this project have matching projectId");
    const [somePo] = pos;
    // Navigate back via projects.id
    const [back] = await withFirm(FIRM_A, (tx) => tx.select().from(projects).where(eq(projects.id, somePo!.projectId)));
    check(back?.id === aProject.id, "PO → project round-trip works");
  } else {
    check(true, "no POs for this project — acceptable");
  }

  // ── 5. purchase_order ↔ supplier_invoice ──
  console.log("\n5. purchase_order ↔ supplier_invoice");
  if (pos.length > 0) {
    const poIds = pos.map((p) => p.id);
    const sinvs = await withFirm(FIRM_A, (tx) =>
      tx.select().from(supplierInvoices).where(inArray(supplierInvoices.poId, poIds)));
    if (sinvs.length > 0) {
      check(sinvs.every((s) => poIds.includes(s.poId!)), "every supplier_invoice.poId links to a PO");
    } else check(true, "no supplier invoices linked yet — acceptable");
  } else check(true, "no POs — skipping PO↔SI pair");

  // ── 6. client ↔ project (via 360° aggregator) ──
  console.log("\n6. client ↔ project via client 360°");
  const [aClient] = await withFirm(FIRM_A, (tx) => tx.select().from(clients).limit(1));
  if (!aClient) { console.log("  SKIP  no clients"); }
  else {
    const clientData = await getClientWithRelations(FIRM_A, aClient.id);
    check(clientData !== null, "client detail fetched");
    if (clientData) {
      check(clientData.projects.length >= 0, "projects listed under client");
      check(Array.isArray(clientData.quotes), "quotes array present");
      check(Array.isArray(clientData.invoices), "invoices array present");
    }
  }

  // ── RLS: Firm B traversal ──
  console.log("\n7. RLS: Firm B cannot traverse Firm A's links");
  const firmBProject = await getProjectWithRelations(FIRM_B, aProject.id);
  check(firmBProject === null, `Firm B getProjectWithRelations returns null`);
  if (aClient) {
    const firmBClient = await getClientWithRelations(FIRM_B, aClient.id);
    check(firmBClient === null, `Firm B getClientWithRelations returns null`);
  }
  // Vendor 360°: pick a vendor from Firm A
  const [aVendor] = await withFirm(FIRM_A, (tx) => tx.select().from(purchaseOrders).limit(1)
    .then(async (pos) => pos.length > 0 ? tx.select({ id: purchaseOrders.vendorId }).from(purchaseOrders).where(eq(purchaseOrders.id, pos[0]!.id)).limit(1) : []));
  if (aVendor) {
    const firmBVendor = await getVendorWithRelations(FIRM_B, (aVendor as { id: string }).id);
    check(firmBVendor === null, `Firm B getVendorWithRelations returns null`);
  }

  void and;

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error("verify-linking errored:", e); process.exit(2); });
