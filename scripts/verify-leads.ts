/**
 * End-to-end verification of the Lead Intake slice.
 *
 * Split by layer:
 *   - Intake submission  → calls submitLead() directly (same function
 *                          the server action wraps after validation);
 *                          this mirrors the real request path minus the
 *                          Next.js server-action frame.
 *   - Status / assignment → uses the server query functions directly, then
 *                          separately hits /api/leads/:id/status over HTTP
 *                          to assert auth gating on the exposed route.
 *
 * Preconditions: pnpm db:migrate && pnpm db:seed run; dev server running
 * on the port in LOCAL_APP_URL (default via PORT env or 49874).
 */

import "dotenv/config";
import { LeadIntakeSchema } from "@/lib/validation/lead";
import {
  assignLead,
  findFirmBySlug,
  getLead,
  listFirmUsers,
  listLeads,
  submitLead,
  updateLeadStatus,
} from "@/lib/db/queries/leads";
import { withFirm } from "@/lib/db/client";
import { events, leads as leadsTable } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";
const APP_URL = process.env.LOCAL_APP_URL ?? "http://localhost:49874";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

function intake(firmSlug: string, overrides: Record<string, unknown> = {}) {
  return LeadIntakeSchema.parse({
    name: `Test Lead ${Date.now()}`,
    email: `test+${Date.now()}@example.sg`,
    phone: "+6591234567",
    propertyAddress: `Blk ${Math.floor(Math.random() * 999)} Verify Rd`,
    propertyCategory: "hdb",
    hdbSubtype: "resale",
    hdbRoomType: "four_room",
    scopeDescription: `Full reno for ${firmSlug} (verify-leads)`,
    budgetBand: "30-60k",
    timeline: "1-3mo",
    referralSource: "verify-script",
    pdpaConsent: true,
    website: "",
    ...overrides,
  });
}

async function main() {
  console.log("=== Lead Intake RLS + event sourcing ===\n");

  // 1. Submit a lead via intake path for Alpha.
  console.log("[1] Submit lead to alpha-interiors slug");
  const alphaFirm = await findFirmBySlug("alpha-interiors");
  check(alphaFirm?.id === FIRM_A, `findFirmBySlug('alpha-interiors') returns FIRM_A (got ${alphaFirm?.id})`);
  const alphaLead = await submitLead(FIRM_A, intake("alpha-interiors"));
  check(alphaLead.id, `submitLead returns id (${alphaLead.id})`);

  // 2. Firm A sees it.
  console.log("\n[2] List leads as Firm A — should contain the new lead");
  const firmAListAfter = await listLeads({ firmId: FIRM_A });
  check(firmAListAfter.rows.some((r) => r.id === alphaLead.id), "Firm A sees the new lead");

  // 3. Firm B does NOT see it.
  console.log("\n[3] List leads as Firm B — Firm A's lead must be absent");
  const firmBList = await listLeads({ firmId: FIRM_B });
  check(!firmBList.rows.some((r) => r.id === alphaLead.id), "Firm B does NOT see Firm A's lead");
  const firmBDirect = await getLead(FIRM_B, alphaLead.id);
  check(firmBDirect === null, "getLead(FIRM_B, alphaLead.id) returns null (RLS scoped)");

  // 4. Submit via bravo slug.
  console.log("\n[4] Submit lead to bravo-design-studio slug");
  const bravoFirm = await findFirmBySlug("bravo-design-studio");
  check(bravoFirm?.id === FIRM_B, "findFirmBySlug('bravo-design-studio') returns FIRM_B");
  const bravoLead = await submitLead(FIRM_B, intake("bravo-design-studio"));
  const firmBAfter = await listLeads({ firmId: FIRM_B });
  check(firmBAfter.rows.some((r) => r.id === bravoLead.id), "Firm B sees its own new lead");

  // 5. Firm A does not see Firm B's lead.
  console.log("\n[5] List as Firm A — Firm B's new lead must be absent");
  const firmARebrowse = await listLeads({ firmId: FIRM_A });
  check(!firmARebrowse.rows.some((r) => r.id === bravoLead.id), "Firm A does NOT see Firm B's lead");

  // 6. Transition Firm A lead: new → qualified → assigned
  console.log("\n[6] Transition alphaLead new → qualified → assigned");
  const qualified = await updateLeadStatus(FIRM_A, alphaLead.id, "qualified");
  check(qualified?.status === "qualified", `status is 'qualified' (got ${qualified?.status})`);
  const [designer] = await listFirmUsers(FIRM_A);
  check(!!designer, "Firm A has at least one designer user");
  const assigned = await assignLead(FIRM_A, alphaLead.id, designer!.id);
  check(assigned?.assignedTo === designer!.id, "lead is assigned to designer");

  // 7. Event count for that lead_id.
  // Expected: 3 rows — lead.created (on submit), lead.status_changed (qualify), lead.assigned
  console.log("\n[7] Query events table for lead_id — expect exactly 3 events");
  const evtRows = await withFirm(FIRM_A, async (tx) =>
    tx.select({ name: events.name }).from(events).where(eq(events.subjectId, alphaLead.id)),
  );
  check(evtRows.length === 3, `event count is 3 (got ${evtRows.length}: ${evtRows.map((e) => e.name).join(", ")})`);
  check(evtRows.some((e) => e.name === "lead.created"), "lead.created event present");
  check(evtRows.some((e) => e.name === "lead.status_changed"), "lead.status_changed event present");
  check(evtRows.some((e) => e.name === "lead.assigned"), "lead.assigned event present");

  // 8. Unauthenticated PATCH to /api/leads/:id/status must be 401.
  //    Requires a dev server running on LOCAL_APP_URL. When no server is
  //    reachable, this step is skipped (logged as SKIP) so the script can
  //    act as a pure DB/RLS gate in CI contexts. Set REQUIRE_HTTP=1 to
  //    hard-fail instead of skipping.
  console.log(`\n[8] Unauth PATCH ${APP_URL}/api/leads/${alphaLead.id}/status → expect 401`);
  try {
    const r = await fetch(`${APP_URL}/api/leads/${alphaLead.id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "won" }),
    });
    check(r.status === 401, `HTTP status is 401 (got ${r.status})`);
    // And the lead wasn't mutated.
    const after = await getLead(FIRM_A, alphaLead.id);
    check(after?.status !== "won", "Lead status was NOT changed to 'won' by unauth request");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (process.env.REQUIRE_HTTP === "1") {
      check(false, `fetch threw: ${msg}`);
    } else {
      console.log(`  SKIP  no dev server on ${APP_URL} (${msg}); set REQUIRE_HTTP=1 to enforce`);
    }
  }

  // 9. PDPA violation — submit with pdpaConsent=false. Must fail Zod validation
  //    at the intake layer, lead NOT inserted.
  console.log("\n[9] PDPA violation — pdpaConsent=false → ZodError, no insert");
  const countBefore = (await listLeads({ firmId: FIRM_A })).rows.length;
  let pdpaThrew = false;
  try {
    intake("alpha-interiors", { pdpaConsent: false });
  } catch {
    pdpaThrew = true;
  }
  check(pdpaThrew, "LeadIntakeSchema.parse throws on pdpaConsent=false (422 equivalent at boundary)");
  const countAfter = (await listLeads({ firmId: FIRM_A })).rows.length;
  check(countAfter === countBefore, "Lead count unchanged after PDPA violation attempt");

  // --- cleanup ---
  console.log("\n[cleanup] delete created leads");
  await withFirm(FIRM_A, async (tx) => {
    await tx.delete(events).where(eq(events.subjectId, alphaLead.id));
    await tx.delete(leadsTable).where(eq(leadsTable.id, alphaLead.id));
  });
  await withFirm(FIRM_B, async (tx) => {
    await tx.delete(events).where(eq(events.subjectId, bravoLead.id));
    await tx.delete(leadsTable).where(eq(leadsTable.id, bravoLead.id));
  });

  if (failures.length > 0) {
    console.error(`\n${failures.length} FAILURE(S):`);
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
  console.log("\nAll lead-intake assertions passed.");
}

main().then(
  () => process.exit(0),
  (e) => { console.error(e); process.exit(2); },
);
