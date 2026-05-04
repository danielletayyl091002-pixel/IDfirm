/**
 * Verify (gap-hunt schema-fixes slice).
 *
 * Three concerns in one migration (0024):
 *   A. invoice_status += 'cancelled' + cancelInvoice helper + AR aging exclusion
 *   B. invoices.paid_amount_cents + recordPartialPayment + markInvoicePaid
 *      + balance derivation everywhere (list / detail / AR aging)
 *   C. lead_source += phone, walk_in, partner, social_media, print_advertising
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  invoices, projects, leads, firms, users, leadSource as leadSourceEnum,
  invoiceStatus as invoiceStatusEnum,
} from "@/lib/db/schema";
import {
  cancelInvoice, recordPartialPayment, markInvoicePaid,
  listInvoices, countInvoicesByStatus, totalOutstandingCents,
  getInvoiceWithRelations,
} from "@/lib/db/queries/invoices";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";
import { createHmac } from "node:crypto";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";
const PORT = process.env.PORT ?? "3000";
const BASE = `http://localhost:${PORT}`;

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function getOwnerId(firmId: string): Promise<string> {
  return withFirm(firmId, async (tx) => {
    const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.role, "owner")).limit(1);
    if (!u) throw new Error("seed missing — no owner");
    return u.id;
  });
}

async function mintCookie(): Promise<string> {
  const r = await withFirm(FIRM_A, async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.role, "owner")).limit(1);
    const [f] = await tx.select().from(firms).where(eq(firms.id, FIRM_A));
    return { u, f };
  });
  if (!r.u || !r.f) throw new Error("seed missing");
  const payload = Buffer.from(JSON.stringify({
    firmId: FIRM_A, userId: r.u.id, name: r.u.name, firmName: r.f.name,
  })).toString("base64url");
  const sig = createHmac("sha256", process.env.AUTH_DEV_COOKIE_SECRET!).update(payload).digest("base64url");
  return `id_ops_dev_firm=${payload}.${sig}`;
}

async function makeInvoice(firmId: string, opts: { totalCents: number; status?: "draft" | "sent" }) {
  return withFirm(firmId, async (tx) => {
    const [p] = await tx.select({ id: projects.id }).from(projects).limit(1);
    if (!p) throw new Error("seed missing — no project");
    const [r] = await tx.insert(invoices).values({
      firmId, projectId: p.id,
      type: "progress",
      amountCents: Math.round(opts.totalCents * 100 / 109),
      gstCents: Math.round(opts.totalCents * 9 / 109),
      totalCents: opts.totalCents,
      status: opts.status ?? "sent",
      invoiceNumber: `VER-${Math.floor(Math.random() * 1e6)}`,
    }).returning({ id: invoices.id });
    return r!.id;
  });
}

async function main() {
  console.log("=== Slice schema-fixes Verify ===\n");

  // Capture starting outstanding so we can confirm partial-payment math.
  const owner = await getOwnerId(FIRM_A);

  // ── (A) invoice_status += 'cancelled' ─────────────────────────────
  console.log("A. Invoice cancellation");

  // Enum check
  check((invoiceStatusEnum.enumValues as readonly string[]).includes("cancelled"),
    "invoice_status enum includes 'cancelled'");

  // Cancel from draft
  const draftId = await makeInvoice(FIRM_A, { totalCents: 100_000, status: "draft" });
  const cancelDraft = await cancelInvoice(FIRM_A, draftId, owner, "issued in error");
  check("ok" in cancelDraft && cancelDraft.ok, "cancelInvoice(draft) returns ok");

  // Cancel from sent
  const sentId = await makeInvoice(FIRM_A, { totalCents: 200_000, status: "sent" });
  const cancelSent = await cancelInvoice(FIRM_A, sentId, owner, "scope changed");
  check("ok" in cancelSent && cancelSent.ok, "cancelInvoice(sent) returns ok");

  // Cancel from paid → reject
  const sentPaidId = await makeInvoice(FIRM_A, { totalCents: 50_000, status: "sent" });
  await markInvoicePaid(FIRM_A, sentPaidId, owner, {});
  const cancelPaid = await cancelInvoice(FIRM_A, sentPaidId, owner, "test");
  check(!("ok" in cancelPaid && cancelPaid.ok)
     && "error" in cancelPaid && cancelPaid.error === "cannot_cancel_paid",
    "cancelInvoice(paid) rejected with cannot_cancel_paid");

  // Already-cancelled idempotency
  const reCancel = await cancelInvoice(FIRM_A, draftId, owner, "again");
  check(!("ok" in reCancel && reCancel.ok) && "error" in reCancel && reCancel.error === "already_cancelled",
    "cancelInvoice(cancelled) rejected with already_cancelled");

  // Reason required
  const noReason = await cancelInvoice(FIRM_A, await makeInvoice(FIRM_A, { totalCents: 1_000 }), owner, "");
  check(!("ok" in noReason && noReason.ok) && "error" in noReason && noReason.error === "reason_required",
    "cancelInvoice with empty reason rejected");

  // Permissions: designer cannot cancel
  check(!hasPermission({ id: "u", role: "designer" }, "INVOICE_CANCEL"),
    "designer cannot INVOICE_CANCEL");
  check(hasPermission({ id: "u", role: "owner" }, "INVOICE_CANCEL"),
    "owner can INVOICE_CANCEL");
  check(hasPermission({ id: "u", role: "senior_designer" }, "INVOICE_CANCEL"),
    "senior_designer can INVOICE_CANCEL");
  check(hasPermission({ id: "u", role: "admin" }, "INVOICE_CANCEL"),
    "admin can INVOICE_CANCEL");
  check(Array.isArray((PERMISSIONS as Record<string, readonly string[]>).INVOICE_CANCEL),
    "INVOICE_CANCEL permission registered");

  // List excludes cancelled by default
  const allList = await listInvoices(FIRM_A, { status: "all" });
  check(allList.every((r) => r.status !== "cancelled"),
    "listInvoices(status='all') excludes cancelled");

  // Cancelled filter returns only cancelled
  const cancelledList = await listInvoices(FIRM_A, { status: "cancelled" });
  check(cancelledList.every((r) => r.status === "cancelled"),
    "listInvoices(status='cancelled') returns only cancelled");
  check(cancelledList.length >= 2, `≥2 cancelled rows from this verify run (got ${cancelledList.length})`);

  // Counts include cancelled bucket
  const counts = await countInvoicesByStatus(FIRM_A);
  check(typeof counts.cancelled === "number" && counts.cancelled >= 2,
    `countInvoicesByStatus.cancelled ≥ 2 (got ${counts.cancelled})`);

  // RLS: cross-firm cancel rejects (Firm B sees nothing of Firm A's invoices)
  const crossCancel = await cancelInvoice(FIRM_B, draftId, owner, "x-firm");
  check(!("ok" in crossCancel && crossCancel.ok) && "error" in crossCancel && crossCancel.error === "not_found",
    "cross-firm cancel rejected with not_found (RLS)");

  // ── (B) Partial payments ──────────────────────────────────────────
  console.log("\nB. Partial payments");

  const partialId = await makeInvoice(FIRM_A, { totalCents: 100_000, status: "sent" });

  // Reject zero / negative
  const zero = await recordPartialPayment(FIRM_A, partialId, owner, 0);
  check(!("ok" in zero && zero.ok) && "error" in zero && zero.error === "amount_must_be_positive_integer",
    "recordPartialPayment(0) rejected");
  const neg = await recordPartialPayment(FIRM_A, partialId, owner, -100);
  check(!("ok" in neg && neg.ok), "recordPartialPayment(-100) rejected");

  // Record 30k of 100k
  const p1 = await recordPartialPayment(FIRM_A, partialId, owner, 30_000, { paymentMethod: "bank", paymentReference: "TXN-1" });
  check("ok" in p1 && p1.ok, "first partial 30k returns ok");
  check("ok" in p1 && p1.ok && p1.newBalanceCents === 70_000,
    `newBalanceCents = 70_000 (got ${"ok" in p1 && p1.ok ? p1.newBalanceCents : "n/a"})`);

  // After 30k partial: status still sent, paid_at still null, paid_amount = 30k
  const after1 = await getInvoiceWithRelations(FIRM_A, partialId);
  check(after1?.invoice.status === "sent", "after partial: status still sent");
  check(after1?.invoice.paidAt === null, "after partial: paid_at still null");
  check(after1?.invoice.paidAmountCents === 30_000, `paid_amount_cents = 30_000 (got ${after1?.invoice.paidAmountCents})`);
  check(after1?.balanceCents === 70_000, `balance = 70_000 (got ${after1?.balanceCents})`);

  // Reject overpayment
  const tooMuch = await recordPartialPayment(FIRM_A, partialId, owner, 80_000);
  check(!("ok" in tooMuch && tooMuch.ok) && "error" in tooMuch && tooMuch.error.startsWith("amount_exceeds_remaining:"),
    "recordPartialPayment(>balance) rejected");

  // Second partial 50k → balance 20k
  const p2 = await recordPartialPayment(FIRM_A, partialId, owner, 50_000);
  check("ok" in p2 && p2.ok, "second partial 50k ok");
  const after2 = await getInvoiceWithRelations(FIRM_A, partialId);
  check(after2?.invoice.paidAmountCents === 80_000, `cumulative paid = 80_000 (got ${after2?.invoice.paidAmountCents})`);
  check(after2?.invoice.status === "sent", "after second partial: still sent");
  check(after2?.invoice.paidAt === null, "after second partial: still paid_at null");

  // Final partial 20k → fully paid (status=paid, paid_at set)
  const p3 = await recordPartialPayment(FIRM_A, partialId, owner, 20_000);
  check("ok" in p3 && p3.ok && p3.newBalanceCents === 0,
    "final partial brings balance to 0");
  const after3 = await getInvoiceWithRelations(FIRM_A, partialId);
  check(after3?.invoice.status === "paid", `status='paid' after full payment (got ${after3?.invoice.status})`);
  check(after3?.invoice.paidAt !== null, "paid_at populated when fully paid");
  check(after3?.balanceCents === 0, "balance=0 after full payment");

  // Cannot partial-pay a paid invoice
  const onPaid = await recordPartialPayment(FIRM_A, partialId, owner, 1);
  check(!("ok" in onPaid && onPaid.ok), "recordPartialPayment(paid invoice) rejected");

  // Cannot partial-pay a cancelled invoice
  const onCancelled = await recordPartialPayment(FIRM_A, draftId, owner, 100);
  check(!("ok" in onCancelled && onCancelled.ok)
     && "error" in onCancelled && onCancelled.error === "invoice_cancelled",
    "recordPartialPayment(cancelled) rejected with invoice_cancelled");

  // Cannot partial-pay a draft (must be sent first)
  const draftPay = await recordPartialPayment(FIRM_A, await makeInvoice(FIRM_A, { totalCents: 1000, status: "draft" }), owner, 100);
  check(!("ok" in draftPay && draftPay.ok)
     && "error" in draftPay && draftPay.error === "invoice_not_sent",
    "recordPartialPayment(draft) rejected with invoice_not_sent");

  // markInvoicePaid one-shot full payment
  const oneShot = await makeInvoice(FIRM_A, { totalCents: 50_000, status: "sent" });
  const mp = await markInvoicePaid(FIRM_A, oneShot, owner, { paymentMethod: "cheque" });
  check("ok" in mp && mp.ok, "markInvoicePaid(sent) returns ok");
  const oneShotAfter = await getInvoiceWithRelations(FIRM_A, oneShot);
  check(oneShotAfter?.invoice.paidAmountCents === 50_000 && oneShotAfter?.invoice.status === "paid",
    "markInvoicePaid sets paid_amount_cents = total_cents and status=paid");

  // Backfill check: existing seed-paid invoices have paid_amount_cents = total_cents
  const seedPaid = await withFirm(FIRM_A, async (tx) =>
    tx.select().from(invoices).where(eq(invoices.status, "paid")));
  const backfillOk = seedPaid.every((r) => r.paidAmountCents === r.totalCents);
  check(backfillOk, `all paid invoices have paid_amount_cents = total_cents (n=${seedPaid.length})`);

  // totalOutstandingCents uses balance, excludes cancelled
  const out = await totalOutstandingCents(FIRM_A);
  const expectedOut = (await listInvoices(FIRM_A))
    .filter((r) => r.status === "sent")
    .reduce((s, r) => s + r.balanceCents, 0);
  check(out === expectedOut,
    `totalOutstanding (${out}) === sum(balance) on sent (${expectedOut})`);

  // ── (C) lead_source enum extension ───────────────────────────────
  console.log("\nC. lead_source enum extension");
  const requiredSources = ["phone", "walk_in", "partner", "social_media", "print_advertising"];
  for (const v of requiredSources) {
    check((leadSourceEnum.enumValues as readonly string[]).includes(v),
      `lead_source includes '${v}'`);
  }
  // Existing values still present
  for (const v of ["web", "whatsapp", "referral", "other"]) {
    check((leadSourceEnum.enumValues as readonly string[]).includes(v),
      `lead_source still includes legacy '${v}'`);
  }

  // Insert a lead with each new value to confirm the DB accepts it.
  for (const src of requiredSources) {
    const insertedId = await withFirm(FIRM_A, async (tx) => {
      const [r] = await tx.insert(leads).values({
        firmId: FIRM_A,
        source: src as never,
        rawInput: { test: "verify-schema-fixes" },
        propertyCategory: "hdb" as never,
        scopeSummary: "verify",
        budgetBandMinCents: 0, budgetBandMaxCents: 0,
        timeline: "flexible",
        status: "new",
        pdpaConsentAt: new Date(),
      }).returning({ id: leads.id });
      return r!.id;
    });
    const back = await withFirm(FIRM_A, async (tx) =>
      (await tx.select().from(leads).where(eq(leads.id, insertedId)))[0]);
    check(back?.source === src, `inserted lead with source='${src}' round-trips`);
    // Cleanup
    await withFirm(FIRM_A, async (tx) => { await tx.delete(leads).where(eq(leads.id, insertedId)); });
  }

  // ── Browser render ─────────────────────────────────────────────────
  console.log("\nBrowser render (live dev server probe)");
  let cookie = "";
  try { cookie = await mintCookie(); } catch {}
  if (cookie) {
    try {
      // Invoice list still renders (cancelled chip present)
      const listRes = await fetch(`${BASE}/dashboard/invoices`, {
        headers: { cookie }, redirect: "manual", signal: AbortSignal.timeout(8000),
      });
      check(listRes.status === 200, `/dashboard/invoices returns 200 (got ${listRes.status})`);
      const listHtml = listRes.status === 200 ? await listRes.text() : "";
      check(listHtml.includes("Cancelled"),
        "invoices list HTML includes Cancelled filter chip");
      // Invoice detail render — find any invoice id from listInvoices
      const some = (await listInvoices(FIRM_A))[0];
      if (some) {
        const detailRes = await fetch(`${BASE}/dashboard/invoices/${some.id}`, {
          headers: { cookie }, redirect: "manual", signal: AbortSignal.timeout(8000),
        });
        check(detailRes.status === 200, `/dashboard/invoices/[id] returns 200 (got ${detailRes.status})`);
      }
    } catch (e) {
      console.log(`  SKIP  no dev server reachable (${e instanceof Error ? e.message : String(e)})`);
    }
  }

  // ── Cleanup all verify-created invoices ────────────────────────────
  await withFirm(FIRM_A, async (tx) => {
    await tx.delete(invoices).where(eq(invoices.id, draftId));
    await tx.delete(invoices).where(eq(invoices.id, sentId));
    await tx.delete(invoices).where(eq(invoices.id, sentPaidId));
    await tx.delete(invoices).where(eq(invoices.id, partialId));
    await tx.delete(invoices).where(eq(invoices.id, oneShot));
  });

  console.log("\n=== Summary ===");
  if (failures.length === 0) {
    console.log("ALL PASS");
    process.exitCode = 0;
    return;
  }
  console.log(`${failures.length} failure(s):`);
  for (const f of failures) console.log("  - " + f);
  process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
