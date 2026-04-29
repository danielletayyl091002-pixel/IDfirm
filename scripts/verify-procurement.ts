/**
 * Procurement slice verification (Phase 2 slice 2A). MODE_A only — no LLM.
 *
 * Exercises:
 *   - agent-mode config round-trip
 *   - vendors CRUD
 *   - PO create (from quote + blank), freeze, PDF, sequential numbering
 *   - GRN create + PO status recompute (partial → fulfilled)
 *   - supplier invoice create + manual match + approve
 *   - payment run create + execute → invoice.paid_at populated
 *   - RLS isolation across every new flow
 *   - procurement agent stub returns not_implemented (or missing_api_key)
 *   - INV and PO number sequences are isolated
 */

import "dotenv/config";
import { eq, and, inArray } from "drizzle-orm";
import { withFirm, db } from "@/lib/db/client";
import {
  quotes, quoteLineItems, clients, projects, firms, vendors,
  purchaseOrders, poLineItems, goodsReceivedNotes, grnLineItems,
  supplierInvoices, supplierInvoiceLineItems, paymentRuns, paymentRunItems,
  events,
} from "@/lib/db/schema";
import { createVendor } from "@/lib/db/queries/vendors";
import {
  createPurchaseOrder, createPoFromQuote, transitionPoStatus,
  createGrn, recomputePoStatusFromGrns, assertPoDraft,
} from "@/lib/db/queries/purchase-orders";
import { createSupplierInvoice, setManualMatch, approveSupplierInvoice } from "@/lib/db/queries/supplier-invoices";
import { createPaymentRun, executePaymentRun } from "@/lib/db/queries/payment-runs";
import { nextNumber, allocateInvoiceNumber } from "@/lib/db/queries/number-sequence";
import { setAgentMode, getAgentModes } from "@/lib/config/agent-mode";
import { runProcurementAgent } from "@/lib/agents/procurement";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function ensureAcceptedQuote(firmId: string): Promise<{ quoteId: string; projectId: string }> {
  const { projectId } = await withFirm(firmId, async (tx) => {
    const [c] = await tx.insert(clients).values({ firmId, name: "Proc Verify Client" }).returning();
    const [p] = await tx.insert(projects).values({ firmId, clientId: c!.id, name: "Proc Verify Project", propertyAddress: "Blk 99 Verify" }).returning();
    return { projectId: p!.id };
  });
  const { quoteId } = await withFirm(firmId, async (tx) => {
    const [q] = await tx.insert(quotes).values({
      firmId, projectId, status: "accepted",
      subtotalCents: 1_000_000, gstCents: 90_000, totalCents: 1_090_000, marginPctBps: 3000,
    }).returning();
    await tx.insert(quoteLineItems).values([
      { firmId, quoteId: q!.id, position: 1, category: "tiling", description: "Tiles", qty: 10, unit: "sqft", unitPriceCents: 50_000, totalCents: 500_000 },
      { firmId, quoteId: q!.id, position: 2, category: "carpentry", description: "Cabinets", qty: 1, unit: "lot", unitPriceCents: 500_000, totalCents: 500_000 },
    ]);
    return { quoteId: q!.id };
  });
  return { quoteId, projectId };
}

async function cleanup(firmId: string, projectId: string) {
  // Scope cleanup to THIS test's fixtures only — never wipe firm-wide
  // procurement state (that destroys seeded vendors/POs and any other
  // verify scripts depending on them).
  await withFirm(firmId, async (tx) => {
    // Find POs for the test project and tear down their downstream chain.
    const projectPos = await tx.select({ id: purchaseOrders.id })
      .from(purchaseOrders).where(eq(purchaseOrders.projectId, projectId));
    const poIds = projectPos.map((p) => p.id);
    if (poIds.length > 0) {
      // supplier_invoices linked to these POs (and their downstream)
      const sis = await tx.select({ id: supplierInvoices.id })
        .from(supplierInvoices).where(inArray(supplierInvoices.poId, poIds));
      const siIds = sis.map((s) => s.id);
      if (siIds.length > 0) {
        // payment_run_items pointing at these supplier_invoices, then runs they belong to
        const pri = await tx.select({ paymentRunId: paymentRunItems.paymentRunId })
          .from(paymentRunItems).where(inArray(paymentRunItems.supplierInvoiceId, siIds));
        const runIds = Array.from(new Set(pri.map((x) => x.paymentRunId)));
        if (runIds.length > 0) {
          await tx.delete(paymentRunItems).where(inArray(paymentRunItems.paymentRunId, runIds));
          await tx.delete(paymentRuns).where(inArray(paymentRuns.id, runIds));
        }
        await tx.delete(supplierInvoiceLineItems).where(inArray(supplierInvoiceLineItems.supplierInvoiceId, siIds));
        await tx.delete(supplierInvoices).where(inArray(supplierInvoices.id, siIds));
      }
      const grns = await tx.select({ id: goodsReceivedNotes.id })
        .from(goodsReceivedNotes).where(inArray(goodsReceivedNotes.poId, poIds));
      const grnIds = grns.map((g) => g.id);
      if (grnIds.length > 0) {
        await tx.delete(grnLineItems).where(inArray(grnLineItems.grnId, grnIds));
        await tx.delete(goodsReceivedNotes).where(inArray(goodsReceivedNotes.id, grnIds));
      }
      await tx.delete(poLineItems).where(inArray(poLineItems.poId, poIds));
      await tx.delete(purchaseOrders).where(inArray(purchaseOrders.id, poIds));
    }
    // Test-specific vendor (created at the start of [A2]); scoped by name.
    await tx.delete(vendors).where(eq(vendors.name, "ACME Building Supplies"));
    const [q] = await tx.select().from(quotes).where(eq(quotes.projectId, projectId));
    if (q) await tx.delete(quotes).where(eq(quotes.id, q.id));
    await tx.delete(projects).where(eq(projects.id, projectId));
  });
}

async function main() {
  console.log("\n=== Procurement verification — MODE_A ===\n");

  // ============================================================
  // [A1] Agent-mode config round-trip + stub gracefully returns
  // ============================================================
  console.log("[A1] Agent-mode toggle + stub dispatch");
  await setAgentMode(FIRM_A, "procurement", "agent");
  const modes = await getAgentModes(FIRM_A);
  check(modes.procurement === "agent", "firms.agent_modes.procurement round-trips to 'agent'");
  const agentRes = await runProcurementAgent({ firmId: FIRM_A, quoteId: null, vendorHint: null });
  check(
    !agentRes.ok && (agentRes.code === "not_implemented" || agentRes.code === "missing_api_key"),
    `procurement agent returns typed not-implemented/missing-key (got code=${!agentRes.ok ? agentRes.code : "ok"})`,
  );
  // Flip back so remaining tests run under manual.
  await setAgentMode(FIRM_A, "procurement", "manual");

  // ============================================================
  // [A2] Prepare seed: accepted quote + vendor
  // ============================================================
  console.log("\n[A2] Prepare accepted quote + vendor");
  // Clean up only this script's own residue from a prior aborted run —
  // do NOT wipe all Firm A projects (that CASCADE-deletes seeded tasks /
  // milestones / daily-logs and breaks every downstream verify script that
  // assumes a fully-seeded Firm A).
  const stale = await withFirm(FIRM_A, (tx) =>
    tx.select({ id: projects.id }).from(projects).where(eq(projects.name, "Proc Verify Project")));
  for (const p of stale) await cleanup(FIRM_A, p.id);
  const { quoteId, projectId } = await ensureAcceptedQuote(FIRM_A);
  const vendor = await createVendor(FIRM_A, {
    name: "ACME Building Supplies", uen: "ACME-UEN",
    gstRegistered: true, paymentTermsDays: 30,
    contactEmail: "ap@acme.sg", xeroContactId: null, bankAccount: null,
  });
  check(!!vendor.id, "vendor created");

  // ============================================================
  // [A3] Create PO from quote → ALPHA-PO-YYYY-0001
  // ============================================================
  console.log("\n[A3] Create PO from quote");
  const po1 = await createPoFromQuote(FIRM_A, { quoteId, vendorId: vendor.id, lineIndices: [0, 1] });
  check(/^ALPHA-PO-\d{4}-0001$/.test(po1.poNumber), `first PO number (${po1.poNumber})`);

  // ============================================================
  // [A4] Create blank PO → ALPHA-PO-YYYY-0002
  // ============================================================
  console.log("\n[A4] Create blank PO (sequential number)");
  const po2 = await createPurchaseOrder(FIRM_A, {
    projectId, vendorId: vendor.id,
    lines: [{ description: "Ad-hoc supply", qty: 1, unit: "lot", unitPriceCents: 200_000, totalCents: 200_000 }],
  });
  check(/^ALPHA-PO-\d{4}-0002$/.test(po2.poNumber), `second PO number (${po2.poNumber})`);

  // ============================================================
  // [A5] Freeze: editing a sent PO → 409 semantics (assertPoDraft)
  // ============================================================
  console.log("\n[A5] Freeze edits on sent PO");
  await transitionPoStatus(FIRM_A, po1.id, "sent");
  const frozen = await assertPoDraft(FIRM_A, po1.id);
  check(!frozen.ok && frozen.status === "sent", "assertPoDraft refuses after sent");

  // ============================================================
  // [A6] RLS: Firm B cannot see Firm A's POs
  // ============================================================
  console.log("\n[A6] RLS isolation on POs");
  const bSees = await withFirm(FIRM_B, (tx) => tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, po1.id)));
  check(bSees.length === 0, "Firm B does not see Firm A's PO");

  // ============================================================
  // [A7] GRN: partial receipt
  // ============================================================
  console.log("\n[A7] GRN partial receipt");
  await transitionPoStatus(FIRM_A, po1.id, "acknowledged");
  const poLines = await withFirm(FIRM_A, (tx) => tx.select().from(poLineItems).where(eq(poLineItems.poId, po1.id)));
  const firstLine = poLines[0]!;
  await createGrn(FIRM_A, {
    poId: po1.id,
    lines: [{ poLineId: firstLine.id, qtyReceived: firstLine.qty - 1, condition: "ok" }],
  });
  await recomputePoStatusFromGrns(FIRM_A, po1.id);
  const [poAfter1] = await withFirm(FIRM_A, (tx) => tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, po1.id)));
  check(poAfter1!.status === "partial", `status=partial after partial receipt (got ${poAfter1?.status})`);

  // ============================================================
  // [A8] GRN: remaining qty → fulfilled
  // ============================================================
  console.log("\n[A8] GRN remainder → fulfilled");
  await createGrn(FIRM_A, {
    poId: po1.id,
    lines: [
      { poLineId: firstLine.id, qtyReceived: 1, condition: "ok" },                // the last 1 of line 1
      { poLineId: poLines[1]!.id, qtyReceived: poLines[1]!.qty, condition: "ok" }, // full line 2
    ],
  });
  await recomputePoStatusFromGrns(FIRM_A, po1.id);
  const [poAfter2] = await withFirm(FIRM_A, (tx) => tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, po1.id)));
  check(poAfter2!.status === "fulfilled", `status=fulfilled (got ${poAfter2?.status})`);

  // ============================================================
  // [A9] Supplier invoice (no PDF — row only); manual match; approve
  // ============================================================
  console.log("\n[A9] Supplier invoice create + manual match + approve");
  const si = await createSupplierInvoice(FIRM_A, {
    vendorId: vendor.id, poId: po1.id,
    invoiceNumber: "SUP-0001", invoiceDate: new Date(),
    totalCents: 1_090_000, gstCents: 90_000,
    sourceDocumentId: null,
    lines: [
      { description: "Tiles", qty: 10, unit: "sqft", unitPriceCents: 50_000, totalCents: 500_000 },
      { description: "Cabinets", qty: 1, unit: "lot", unitPriceCents: 500_000, totalCents: 500_000 },
    ],
  });
  check(!!si.id, "supplier invoice created");

  const match = { lines: [
    { poLineId: firstLine.id, invoiceLineIdx: 0, grnLineCount: 1, variance_pct: 0, status: "matched" },
    { poLineId: poLines[1]!.id, invoiceLineIdx: 1, grnLineCount: 1, variance_pct: 0, status: "matched" },
  ]};
  await setManualMatch(FIRM_A, si.id, match, "matched");
  const [siAfter] = await withFirm(FIRM_A, (tx) => tx.select().from(supplierInvoices).where(eq(supplierInvoices.id, si.id)));
  check(siAfter!.status === "matched" && siAfter!.matchResult !== null, "match_result populated + status=matched");

  const appr = await approveSupplierInvoice(FIRM_A, si.id);
  check(appr.ok, "approve ok");

  // ============================================================
  // [A10] Payment run execute → invoice paid
  // ============================================================
  console.log("\n[A10] Payment run create + execute");
  const pr = await createPaymentRun(FIRM_A, { scheduledFor: new Date(), supplierInvoiceIds: [si.id] });
  check(pr.totalCents === 1_090_000, `payment run total = 1090000 (got ${pr.totalCents})`);
  const exec = await executePaymentRun(FIRM_A, pr.id);
  check(exec.ok && "marked" in exec && exec.marked === 1, "execute marked 1 invoice");
  const [siPaid] = await withFirm(FIRM_A, (tx) => tx.select().from(supplierInvoices).where(eq(supplierInvoices.id, si.id)));
  check(siPaid!.status === "paid", "supplier invoice status=paid");
  const evRows = await withFirm(FIRM_A, (tx) => tx.select().from(events).where(and(eq(events.subjectType, "payment_run"), eq(events.subjectId, pr.id))));
  check(evRows.length >= 2, `payment_run events emitted (${evRows.length})`);

  // ============================================================
  // [A11] RLS across new flows: Firm B sees none of the above
  // ============================================================
  console.log("\n[A11] Firm B sees NONE of Firm A's specific procurement rows");
  const leaks = await withFirm(FIRM_B, async (tx) => ({
    v:  (await tx.select().from(vendors).where(eq(vendors.id, vendor.id))).length,
    po: (await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, po1.id))).length,
    si: (await tx.select().from(supplierInvoices).where(eq(supplierInvoices.id, si.id))).length,
    pr: (await tx.select().from(paymentRuns).where(eq(paymentRuns.id, pr.id))).length,
  }));
  check(leaks.v === 0, "Firm B can't see Firm A's vendor by id");
  check(leaks.po === 0, "Firm B can't see Firm A's PO by id");
  check(leaks.si === 0, "Firm B can't see Firm A's supplier invoice by id");
  check(leaks.pr === 0, "Firm B can't see Firm A's payment run by id");

  // ============================================================
  // [A12] Invoice vs PO sequences isolated
  // ============================================================
  console.log("\n[A12] Invoice and PO sequences are isolated");
  const inv = await allocateInvoiceNumber(FIRM_A, { prefix: "ALPHA", year: 2099 });
  const inv2 = await allocateInvoiceNumber(FIRM_A, { prefix: "ALPHA", year: 2099 });
  const poNum = await nextNumber(FIRM_A, "PO", { prefix: "ALPHA", year: 2099 });
  check(inv2.seq === inv.seq + 1, "invoice seq increments");
  check(poNum.seq === 1, "PO seq starts from 1 (independent of invoice)");

  // ============================================================
  // [A13] PDF buffer for PO
  // ============================================================
  console.log("\n[A13] PO PDF render");
  const { renderPoBuffer } = await import("@/lib/pdf/purchase-order");
  const pdf = await renderPoBuffer({
    firm: { name: "Alpha Interiors Pte Ltd", uen: "202100001A" },
    vendor: { name: vendor.name, uen: vendor.uen, email: vendor.contactEmail, paymentTermsDays: vendor.paymentTermsDays },
    po: { poNumber: po1.poNumber, status: "fulfilled", totalCents: 1_090_000, gstCents: 90_000, issuedAt: new Date(), expectedDeliveryAt: null },
    lines: [{ description: "t", qty: 1, unit: "pc", unitPriceCents: 100, totalCents: 100 }],
  });
  check(pdf.subarray(0, 4).toString() === "%PDF", "%PDF magic");

  // ============================================================
  // [A14] GRN PDF render
  // ============================================================
  console.log("\n[A14] GRN PDF render");
  const { renderGrnBuffer } = await import("@/lib/pdf/grn");
  const gpdf = await renderGrnBuffer({
    firm: { name: "Alpha", uen: null }, poNumber: po1.poNumber,
    receivedAt: new Date(), receivedByName: "Demo", conditionNotes: "all good",
    lines: [{ description: "t", qtyReceived: 1, condition: "ok" }],
  });
  check(gpdf.subarray(0, 4).toString() === "%PDF", "%PDF magic");

  // ============================================================
  // cleanup
  // ============================================================
  // Unset any inserted payment runs, GRNs, SIs, POs, vendor, quote, project.
  await cleanup(FIRM_A, projectId);

  console.log(`\n${failures.length} failure(s)`);
  if (failures.length > 0) { for (const f of failures) console.error(` - ${f}`); process.exit(1); }
  console.log("All procurement assertions passed.");
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(2); });

void inArray; void firms;
