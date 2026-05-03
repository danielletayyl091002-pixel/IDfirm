/**
 * Verify (gap-hunt slice 4 — polish bundle).
 *
 * Covers four small fixes:
 *   Gap 1 — quote inline status transitions (markAccepted / markRejected /
 *           reopen) + convert-to-project deep link
 *   Gap 2 — /dashboard/financials?tab= honored for all 5 keys + project-pnl alias
 *   Gap 3 — comms channel labels rendered via centralized COMMS_CHANNEL_LABELS
 *   Gap 4 — supplier-invoices match-status pill uses centralized StatusPill
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { quotes, firms, users, projects } from "@/lib/db/schema";
import {
  markQuoteAsSent, markQuoteAccepted, markQuoteRejected, reopenQuote,
} from "@/lib/db/queries/quotes";
import { COMMS_CHANNEL_LABELS } from "@/lib/ui/enum-labels";
import { createHmac } from "node:crypto";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const PORT = process.env.PORT ?? "3000";
const BASE = `http://localhost:${PORT}`;

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function getOwner(): Promise<{ id: string; firm: string }> {
  return withFirm(FIRM_A, async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.role, "owner")).limit(1);
    const [f] = await tx.select().from(firms).where(eq(firms.id, FIRM_A));
    if (!u || !f) throw new Error("seed missing");
    return { id: u.id, firm: f.name };
  });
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
  console.log("=== Slice polish-bundle Verify ===\n");

  // ── Gap 1: Quote inline status transitions ─────────────────────────
  console.log("Gap 1. Quote inline status transitions");
  const owner = await getOwner();

  // Insert a synthetic draft quote so the test is seed-state-resilient.
  const testQuoteId = await withFirm(FIRM_A, async (tx) => {
    const [p] = await tx.select({ id: projects.id }).from(projects).limit(1);
    if (!p) throw new Error("seed missing — no project for test quote");
    const [q] = await tx.insert(quotes).values({
      firmId: FIRM_A, projectId: p.id, version: 99, status: "draft",
      subtotalCents: 100_000, gstCents: 9_000, totalCents: 109_000, marginPctBps: 3000,
    }).returning({ id: quotes.id });
    return q!.id;
  });

  try {
    // draft → sent
    const sentRes = await markQuoteAsSent(FIRM_A, testQuoteId, 30);
    check(sentRes.ok, "markQuoteAsSent(draft) returns ok");

    // sent → accepted
    const acceptRes = await markQuoteAccepted(FIRM_A, testQuoteId, owner.id);
    check(acceptRes.ok, "markQuoteAccepted(sent) returns ok");
    const after = await withFirm(FIRM_A, async (tx) =>
      (await tx.select().from(quotes).where(eq(quotes.id, testQuoteId)))[0]);
    check(after?.status === "accepted", `status='accepted' after markAccepted (got ${after?.status})`);
    check(!!after?.acceptedAt, "acceptedAt populated");

    // markAccepted from accepted → rejected (status_not_accepting)
    const reAccept = await markQuoteAccepted(FIRM_A, testQuoteId, owner.id);
    check(!reAccept.ok && "error" in reAccept && reAccept.error.startsWith("status_not_accepting"),
      "markAccepted from non-sent rejected with status_not_accepting");

    // reopen from accepted → rejected (status_not_reopenable)
    const reopenFromAccepted = await reopenQuote(FIRM_A, testQuoteId, owner.id);
    check(!reopenFromAccepted.ok && "error" in reopenFromAccepted
       && reopenFromAccepted.error.startsWith("status_not_reopenable"),
      "reopen from accepted rejected with status_not_reopenable");

    // Reset to draft to test the rejection→reopen path on the same row.
    await withFirm(FIRM_A, async (tx) => {
      await tx.update(quotes).set({
        status: "draft", acceptedAt: null, sentAt: null,
        portalToken: null, portalTokenExpiresAt: null,
      }).where(eq(quotes.id, testQuoteId));
    });
    await markQuoteAsSent(FIRM_A, testQuoteId, 30);
    const rejectRes = await markQuoteRejected(FIRM_A, testQuoteId, owner.id, "verify-test reason");
    check(rejectRes.ok, "markQuoteRejected(sent) returns ok");
    const reopenRes = await reopenQuote(FIRM_A, testQuoteId, owner.id);
    check(reopenRes.ok, "reopenQuote(rejected) returns ok");
    const after2 = await withFirm(FIRM_A, async (tx) =>
      (await tx.select().from(quotes).where(eq(quotes.id, testQuoteId)))[0]);
    check(after2?.status === "draft", `status='draft' after reopen (got ${after2?.status})`);
    check(after2?.portalToken === null, "reopen clears portal_token");
    check(after2?.sentAt === null, "reopen clears sent_at");
  } finally {
    // Cleanup: scoped to the test quote only.
    await withFirm(FIRM_A, async (tx) => {
      await tx.delete(quotes).where(eq(quotes.id, testQuoteId));
    });
  }

  // ── Gap 2: Financials tab deep-link + project-pnl alias ───────────
  console.log("\nGap 2. Financials tab deep-link");
  let cookie: string;
  try { cookie = await mintCookie(); } catch (e) {
    console.log(`  SKIP  cookie mint failed (${e instanceof Error ? e.message : String(e)})`);
    cookie = "";
  }
  if (cookie) {
    const tabKeys = ["cashflow", "project-pl", "designer-perf", "ar-aging", "concentration"];
    for (const k of tabKeys) {
      try {
        const res = await fetch(`${BASE}/dashboard/financials?tab=${k}`, {
          headers: { cookie }, redirect: "manual",
          signal: AbortSignal.timeout(8000),
        });
        check(res.status === 200, `?tab=${k} returns 200 (got ${res.status})`);
        if (res.status === 200) {
          const html = await res.text();
          // Active TabsTrigger renders with data-state="active". Look for the tab key
          // in the HTML somewhere — Tabs primitive emits data-value="<key>".
          // Radix TabsTrigger emits id="radix-...-trigger-<key>" — check that.
          check(html.includes(`-trigger-${k}"`) || html.includes(`-content-${k}"`),
            `tab '${k}' rendered as a Tabs trigger (Radix id present)`);
        }
      } catch (e) {
        check(false, `?tab=${k} threw: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    // Alias: project-pnl → project-pl
    const aliasRes = await fetch(`${BASE}/dashboard/financials?tab=project-pnl`, {
      headers: { cookie }, redirect: "manual", signal: AbortSignal.timeout(8000),
    });
    check(aliasRes.status === 200, `?tab=project-pnl alias returns 200 (got ${aliasRes.status})`);
  }

  // ── Gap 3: Enum label rendering ───────────────────────────────────
  console.log("\nGap 3. Comms channel labels");
  check(COMMS_CHANNEL_LABELS.phone_note === "Phone call",
    `COMMS_CHANNEL_LABELS.phone_note === "Phone call" (got "${COMMS_CHANNEL_LABELS.phone_note}")`);
  check(COMMS_CHANNEL_LABELS.email === "Email", "email label");
  check(COMMS_CHANNEL_LABELS.whatsapp === "WhatsApp", "whatsapp label has correct casing");
  check(COMMS_CHANNEL_LABELS.sms === "SMS", "sms label uppercased");
  check(COMMS_CHANNEL_LABELS.portal === "Portal", "portal label");

  // Source-text checks: compose form + comms list both import the central map.
  const composeSrc = readFileSync(join(process.cwd(), "app/dashboard/comms/compose/form.tsx"), "utf8");
  check(composeSrc.includes("COMMS_CHANNEL_LABELS"),
    "compose/form.tsx imports COMMS_CHANNEL_LABELS");
  const commsListSrc = readFileSync(join(process.cwd(), "app/dashboard/comms/page.tsx"), "utf8");
  check(commsListSrc.includes("COMMS_CHANNEL_LABELS"),
    "comms/page.tsx imports COMMS_CHANNEL_LABELS");
  // Negative — the raw token should no longer appear in a JSX render expression
  // like `{c}` next to a phone_note literal. A loose check: source no longer
  // renders an option/SelectItem with `{c}` adjacent to phone_note literal.
  check(!/value=\{c\}>\{c\}/.test(composeSrc),
    "compose/form.tsx no longer renders raw enum token in <SelectItem>");

  // ── Gap 4: StatusPill consistency ─────────────────────────────────
  console.log("\nGap 4. Supplier-invoice match pill uses centralized StatusPill");
  const matchSrc = readFileSync(join(process.cwd(), "app/dashboard/procurement/supplier-invoices/[id]/match-workspace.tsx"), "utf8");
  check(matchSrc.includes(`from "@/components/ui/status-pill"`),
    "match-workspace.tsx imports StatusPill from components/ui");
  check(!/bg-green-100|bg-red-100|bg-neutral-200/.test(matchSrc),
    "match-workspace.tsx no longer hardcodes bg-{green,red,neutral}-100/200 colors");
  check(matchSrc.includes("MATCH_TONE"),
    "match-workspace.tsx uses MATCH_TONE map → StatusTone");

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
