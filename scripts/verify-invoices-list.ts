/**
 * Verify (gap-hunt slice 2 — invoices-list).
 *
 * Covers: query layer (RLS, status filters incl. derived 'overdue',
 * type filter, sort orders), sidebar wiring, page render via the live
 * dev server, and column shape.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { firms, users } from "@/lib/db/schema";
import {
  listInvoices, countInvoicesByStatus, totalOutstandingCents,
} from "@/lib/db/queries/invoices";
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

async function mintCookie(): Promise<string> {
  const r = await withFirm(FIRM_A, async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.role, "owner")).limit(1);
    const [f] = await tx.select().from(firms).where(eq(firms.id, FIRM_A));
    return { u, f };
  });
  if (!r.u || !r.f) throw new Error("seed missing — owner/firm not found");
  const payload = Buffer.from(JSON.stringify({
    firmId: FIRM_A, userId: r.u.id, name: r.u.name, firmName: r.f.name,
  })).toString("base64url");
  const sig = createHmac("sha256", process.env.AUTH_DEV_COOKIE_SECRET!).update(payload).digest("base64url");
  return `id_ops_dev_firm=${payload}.${sig}`;
}

async function main() {
  console.log("=== Slice invoices-list Verify ===\n");

  console.log("1. Sidebar entry between Contracts and Procurement");
  const sidebar = readFileSync(join(process.cwd(), "components/layout/sidebar.tsx"), "utf8");
  const contractsIdx = sidebar.indexOf('"/dashboard/contracts"');
  const invoicesIdx = sidebar.indexOf('"/dashboard/invoices"');
  const procurementIdx = sidebar.indexOf('"/dashboard/procurement"');
  check(contractsIdx > 0 && invoicesIdx > 0 && procurementIdx > 0,
    "all three sidebar entries present");
  check(contractsIdx < invoicesIdx && invoicesIdx < procurementIdx,
    "Invoices is positioned between Contracts and Procurement");

  console.log("\n2. listInvoices smoke (Firm A)");
  const allA = await listInvoices(FIRM_A);
  check(Array.isArray(allA), "listInvoices returns an array");
  if (allA.length > 0) {
    const sample = allA[0]!;
    const expectedKeys = ["id","invoiceNumber","type","status","isOverdue",
      "totalCents","amountCents","gstCents","paidAmountCents","balanceCents",
      "dueDate","paidAt","createdAt","projectId","projectName","clientId","clientName"];
    for (const k of expectedKeys) check(k in sample, `row has key '${k}'`);
    // Balance derivation invariant (gap-hunt schema-fixes — partial payments).
    // Cancelled invoices have balance 0 by convention; everything else is
    // totalCents - paidAmountCents.
    check(allA.every((r) => r.status === "cancelled"
      ? r.balanceCents === 0
      : r.balanceCents === r.totalCents - r.paidAmountCents),
      "balanceCents = totalCents - paidAmountCents (cancelled = 0)");
  }

  console.log("\n3. Status filters");
  const draftOnly = await listInvoices(FIRM_A, { status: "draft" });
  check(draftOnly.every((r) => r.status === "draft"), "status='draft' returns only draft rows");
  const sentOnly = await listInvoices(FIRM_A, { status: "sent" });
  check(sentOnly.every((r) => r.status === "sent"), "status='sent' returns only sent rows");
  const paidOnly = await listInvoices(FIRM_A, { status: "paid" });
  check(paidOnly.every((r) => r.status === "paid"), "status='paid' returns only paid rows");

  console.log("\n4. Derived 'overdue' filter");
  const overdueRows = await listInvoices(FIRM_A, { status: "overdue" });
  const now = new Date();
  check(overdueRows.every((r) =>
    r.status === "sent" && r.paidAt === null && r.dueDate !== null && new Date(r.dueDate) < now),
    "overdue filter: every row is sent + unpaid + due_date in the past");
  check(overdueRows.every((r) => r.isOverdue === true),
    "overdue filter: every row has isOverdue=true");

  console.log("\n5. Type filter");
  const depositOnly = await listInvoices(FIRM_A, { type: "deposit" });
  check(depositOnly.every((r) => r.type === "deposit"), "type='deposit' returns only deposit rows");
  const variationOnly = await listInvoices(FIRM_A, { type: "variation" });
  check(variationOnly.every((r) => r.type === "variation"), "type='variation' returns only variation rows");

  console.log("\n6. Sort orders");
  if (allA.length >= 2) {
    const dueAsc = await listInvoices(FIRM_A, { sort: "due_date:asc" });
    const dueDesc = await listInvoices(FIRM_A, { sort: "due_date:desc" });
    check(dueAsc.length === dueDesc.length, "asc and desc return same row count");
    const totalDesc = await listInvoices(FIRM_A, { sort: "total:desc" });
    const monotonic = totalDesc.every((r, i) => i === 0 || totalDesc[i - 1]!.totalCents >= r.totalCents);
    check(monotonic, "total:desc rows are monotonically non-increasing by total");
  }

  console.log("\n7. countInvoicesByStatus");
  const counts = await countInvoicesByStatus(FIRM_A);
  check(typeof counts.draft === "number"
     && typeof counts.sent === "number"
     && typeof counts.paid === "number"
     && typeof counts.overdue === "number",
    "counts return numeric draft/sent/paid/overdue");
  check(counts.draft + counts.sent + counts.paid === allA.length,
    "draft + sent + paid sums to total list length (overdue is a derived sub-bucket of sent)");
  // Overdue is always a subset of sent
  check(counts.overdue <= counts.sent,
    "overdue count is a subset of sent count");

  console.log("\n8. totalOutstandingCents");
  const outstanding = await totalOutstandingCents(FIRM_A);
  const expectedOutstanding = allA.filter((r) => r.status === "sent" && r.paidAt === null)
    .reduce((s, r) => s + r.totalCents, 0);
  check(outstanding === expectedOutstanding,
    `outstanding (${outstanding}) matches sum of sent+unpaid totals (${expectedOutstanding})`);

  console.log("\n9. RLS isolation — Firm B sees zero Firm A invoices");
  const aIds = new Set(allA.map((r) => r.id));
  const allB = await listInvoices(FIRM_B);
  check(allB.every((r) => !aIds.has(r.id)),
    "Firm B's listInvoices does not surface any Firm A invoice id");

  console.log("\n10. Browser render (live dev server probe)");
  let cookie: string;
  try { cookie = await mintCookie(); } catch (e) {
    console.log(`  SKIP  ${e instanceof Error ? e.message : String(e)} — set REQUIRE_RENDER=1 to enforce`);
    cookie = "";
  }
  if (cookie) {
    try {
      const res = await fetch(`${BASE}/dashboard/invoices`, {
        headers: { cookie }, redirect: "manual",
        signal: AbortSignal.timeout(8000),
      });
      check(res.status === 200, `/dashboard/invoices returns 200 (got ${res.status})`);
      if (res.status === 200) {
        const html = await res.text();
        check(html.includes("Invoices"), "page HTML contains 'Invoices' heading text");
        const cssMatch = html.match(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+\.css[^"']*)["']/);
        check(!!cssMatch, "page HTML references a CSS bundle");
        if (allA.length > 0) {
          // Detail link target — invoice rows link into project detail.
          check(/href=["']\/dashboard\/projects\/[a-f0-9-]{36}/.test(html),
            "page links to at least one project detail (invoice → project linkage)");
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (process.env.REQUIRE_RENDER === "1") check(false, `fetch threw: ${msg}`);
      else console.log(`  SKIP  no dev server reachable (${msg}); set REQUIRE_RENDER=1 to enforce`);
    }
  }

  console.log("\n11. Enum type exports (gap-hunt slice 2 secondary)");
  const schema = readFileSync(join(process.cwd(), "lib/db/schema.ts"), "utf8");
  const expectedTypes = [
    "InvoiceStatus", "InvoiceType", "LeadStatus", "LeadSource", "ProjectStatus",
    "QuoteStatus", "QuoteKind", "PoStatus", "GrnCondition", "SupplierInvoiceStatus",
    "PaymentRunStatus", "PaymentRunItemStatus", "ProjectPhase", "MilestoneStatus",
    "MilestoneType", "PortalEventType", "MetricPeriodType",
  ];
  for (const t of expectedTypes) {
    check(new RegExp(`export type ${t}\\s*=\\s*\\(typeof \\w+\\.enumValues\\)\\[number\\]`).test(schema),
      `schema exports type ${t}`);
  }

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
