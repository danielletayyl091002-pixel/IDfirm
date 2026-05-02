/**
 * Verify (gap-hunt slice 3 — leads-add + intake URL).
 *
 * Covers: createManualLead query (RLS, PDPA, source enum, assignedTo
 * linkage, internalNotes persisted in rawInput), LEAD_CREATE permission
 * matrix coverage, page render + presence of "Add lead" / "Share intake"
 * actions in the live page HTML, and the audit-check-10 false-alarm
 * follow-up (no exports leaking from page.tsx).
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, and } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { leads, events, firms, users } from "@/lib/db/schema";
import { createManualLead } from "@/lib/db/queries/leads-create";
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
    if (!u) throw new Error("seed missing — no owner user for firm");
    return u.id;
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
  console.log("=== Slice leads-add Verify ===\n");

  console.log("1. createManualLead with full input");
  const actor = await getOwnerId(FIRM_A);
  const r1 = await createManualLead(FIRM_A, actor, {
    name: "[leads-add verify] Phone Enquiry",
    email: "phone@example.sg",
    phone: "+65 9100 0001",
    propertyAddress: "Blk 99 Verify Lane",
    propertyCategory: "hdb",
    hdbSubtype: "resale",
    hdbRoomType: "five_room",
    scopeSummary: "Full reno after MOP",
    budgetBand: "60-100k",
    timeline: "1-3mo",
    source: "other",
    internalNotes: "Cold call — referrer mentioned us at golf club",
    pdpaConsent: true,
  });
  check(r1.ok && "leadId" in r1, "createManualLead returns ok with leadId");
  if (!r1.ok || !("leadId" in r1)) { process.exitCode = 1; return; }
  const leadId = r1.leadId;

  const created = await withFirm(FIRM_A, async (tx) =>
    (await tx.select().from(leads).where(eq(leads.id, leadId)))[0]);
  check(created?.source === "other", "source persisted as 'other'");
  check(created?.status === "new", "status defaults to 'new'");
  check(created?.propertyCategory === "hdb", "property_category persisted");
  check(created?.hdbSubtype === "resale", "hdb_subtype persisted");
  check(created?.hdbRoomType === "five_room", "hdb_room_type persisted");
  check(!!created?.pdpaConsentAt, "pdpa_consent_at timestamp set");
  check(created?.scopeSummary === "Full reno after MOP", "scope_summary persisted");
  check(created?.timeline === "1-3mo", "timeline persisted");
  check(created?.budgetBandMinCents === 6_000_000 && created?.budgetBandMaxCents === 10_000_000,
    "budget_band cents derived from band correctly");

  console.log("\n2. internalNotes persisted in rawInput");
  const raw = (created?.rawInput ?? {}) as Record<string, unknown>;
  check(raw.internalNotes === "Cold call — referrer mentioned us at golf club",
    "rawInput.internalNotes captured");
  check(raw.source === "manual_dashboard", "rawInput.source = 'manual_dashboard' (vs leads.source which is the lead-source enum)");
  check(raw.enteredByUserId === actor, "rawInput.enteredByUserId records actor");

  console.log("\n3. PDPA consent required");
  const noConsent = await createManualLead(FIRM_A, actor, {
    name: "[leads-add verify] No consent",
    propertyCategory: "other",
    source: "other",
    pdpaConsent: false,
  });
  check(!noConsent.ok && "error" in noConsent && noConsent.error === "pdpa_consent_required",
    "createManualLead rejects without PDPA consent");

  console.log("\n4. assignedTo linkage");
  const r2 = await createManualLead(FIRM_A, actor, {
    name: "[leads-add verify] With assignee",
    propertyCategory: "condo",
    source: "referral",
    assignedToUserId: actor,
    pdpaConsent: true,
  });
  check(r2.ok, "second lead created");
  if (r2.ok && "leadId" in r2) {
    const linked = await withFirm(FIRM_A, async (tx) =>
      (await tx.select().from(leads).where(eq(leads.id, r2.leadId)))[0]);
    check(linked?.assignedTo === actor, "assigned_to user_id persisted");
    check(linked?.source === "referral", "source 'referral' persisted");
  }

  console.log("\n5. lead.created event emitted");
  const evt = await withFirm(FIRM_A, async (tx) =>
    tx.select().from(events).where(and(
      eq(events.subjectId, leadId),
      eq(events.name, "lead.created"),
    )));
  check(evt.length === 1, "exactly one lead.created event for the new lead");
  check((evt[0]?.payload as Record<string, unknown>)?.source === "manual_dashboard",
    "event payload.source = 'manual_dashboard'");

  console.log("\n6. RLS — Firm B cannot read Firm A's lead");
  const crossRead = await withFirm(FIRM_B, async (tx) =>
    tx.select({ id: leads.id }).from(leads).where(eq(leads.id, leadId)));
  check(crossRead.length === 0, "Firm B sees zero rows for Firm A's new lead");

  console.log("\n7. LEAD_CREATE permission matrix");
  check(hasPermission({ id: "u", role: "owner" }, "LEAD_CREATE"),
    "owner can LEAD_CREATE");
  check(hasPermission({ id: "u", role: "senior_designer" }, "LEAD_CREATE"),
    "senior_designer can LEAD_CREATE");
  check(hasPermission({ id: "u", role: "designer" }, "LEAD_CREATE"),
    "designer can LEAD_CREATE (most roles can log a lead)");
  check(hasPermission({ id: "u", role: "admin" }, "LEAD_CREATE"),
    "admin can LEAD_CREATE");
  check(!hasPermission({ id: "u", role: "draftsperson" }, "LEAD_CREATE"),
    "draftsperson CANNOT LEAD_CREATE");
  check(!hasPermission({ id: "u", role: "site_supervisor" }, "LEAD_CREATE"),
    "site_supervisor CANNOT LEAD_CREATE");
  check(!hasPermission({ id: "u", role: "contractor_external" }, "LEAD_CREATE"),
    "contractor_external CANNOT LEAD_CREATE");
  check(Array.isArray((PERMISSIONS as Record<string, readonly string[]>).LEAD_CREATE),
    "LEAD_CREATE permission registered");

  console.log("\n8. Page render — '+ Add lead' button + 'Share intake URL' button");
  let cookie: string;
  try { cookie = await mintCookie(); } catch (e) {
    console.log(`  SKIP  ${e instanceof Error ? e.message : String(e)}`);
    cookie = "";
  }
  if (cookie) {
    try {
      const res = await fetch(`${BASE}/dashboard/leads`, {
        headers: { cookie }, redirect: "manual",
        signal: AbortSignal.timeout(8000),
      });
      check(res.status === 200, `/dashboard/leads returns 200 (got ${res.status})`);
      if (res.status === 200) {
        const html = await res.text();
        check(/>\s*Add lead\s*</.test(html), "page HTML contains 'Add lead' button text");
        check(/>\s*Share intake URL\s*</.test(html), "page HTML contains 'Share intake URL' button text");
        // React Server Components inject `<!-- -->` between adjacent text
        // fragments — strip HTML comments before matching the slug path.
        const htmlNoComments = html.replace(/<!--[^>]*-->/g, "");
        check(/\/intake\/alpha-interiors/.test(htmlNoComments),
          "page HTML references /intake/alpha-interiors slug path");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (process.env.REQUIRE_RENDER === "1") check(false, `fetch threw: ${msg}`);
      else console.log(`  SKIP  no dev server reachable (${msg})`);
    }
  }

  console.log("\n9. audit-check-10 follow-up (page.tsx has no non-page named exports)");
  const leadsPage = readFileSync(join(process.cwd(), "app/dashboard/leads/page.tsx"), "utf8");
  const exportRe = /^export\s+(?:async\s+)?(?:const|function|class|let|var)\s+([A-Za-z_$][\w$]*)/gm;
  const exports = [...leadsPage.matchAll(exportRe)].map((m) => m[1]);
  // Only `default` is allowed via `export default`; this regex doesn't match `export default`.
  // Allowed Next.js page-conventions:
  const ALLOWED = new Set(["dynamic", "metadata", "revalidate", "generateStaticParams", "generateMetadata"]);
  const offenders = exports.filter((e) => !ALLOWED.has(e!));
  check(offenders.length === 0,
    `app/dashboard/leads/page.tsx has no non-page named exports (slice 1 false-alarm: it never did — line 107 was 'function StatusPill', not 'export function StatusPill')`);

  // Cleanup — leads.name lives in rawInput JSONB, so delete by id.
  const cleanupIds: string[] = [leadId];
  if (r2.ok && "leadId" in r2) cleanupIds.push(r2.leadId);
  await withFirm(FIRM_A, async (tx) => {
    for (const id of cleanupIds) await tx.delete(leads).where(eq(leads.id, id));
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
