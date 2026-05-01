/**
 * Verify (slice clients-add): direct client creation.
 * 6 assertions per spec. Exercises the createClient query helper
 * (server action wraps it) and the CLIENT_CREATE permission matrix.
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { clients, events, users } from "@/lib/db/schema";
import { createClient } from "@/lib/db/queries/clients";
import { recordReferral } from "@/lib/clients/referrals";
import { hasPermission, PERMISSIONS } from "@/lib/auth/permissions";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

async function getOwnerId(firmId: string): Promise<string> {
  return withFirm(firmId, async (tx) => {
    const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.role, "owner")).limit(1);
    if (!u) throw new Error("seed missing — no owner user for firm");
    return u.id;
  });
}

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function main() {
  console.log("=== Slice clients-add Verify ===\n");

  console.log("1. Create client with all fields populated");
  const actor = await getOwnerId(FIRM_A);
  const r1 = await createClient(FIRM_A, actor, {
    name: "[clients-add verify] Direct Create",
    email: "verify@example.sg",
    phone: "+65 9000 0001",
    address: "Blk 1 Verify Lane",
    tier: "standard",
    tierOverride: true,
    referralSource: "Walk-in",
    notesRelationship: "Test relationship note",
    pdpaConsent: true,
  });
  check(r1.ok && "clientId" in r1, "createClient returns ok with clientId");
  if (!r1.ok || !("clientId" in r1)) { fail(); return; }
  const clientId = r1.clientId;

  const created = await withFirm(FIRM_A, async (tx) =>
    (await tx.select().from(clients).where(eq(clients.id, clientId)))[0]);
  check(created?.name === "[clients-add verify] Direct Create", "name persisted");
  check(created?.email === "verify@example.sg", "email persisted");
  check(created?.phone === "+65 9000 0001", "phone persisted");
  check(created?.address === "Blk 1 Verify Lane", "address persisted");
  check(created?.referralSource === "Walk-in", "referral_source persisted");
  check(created?.notesRelationship === "Test relationship note", "notes_relationship persisted");

  console.log("\n2. PDPA consent timestamp captured");
  check(!!created?.pdpaConsentAt, "pdpa_consent_at set on create");
  check(
    created?.pdpaConsentAt ? Date.now() - new Date(created.pdpaConsentAt).getTime() < 60_000 : false,
    "pdpa_consent_at within last 60s",
  );

  console.log("\n3. Tier override flag respects manual selection");
  check(created?.tier === "standard", "tier persisted as 'standard'");
  check(created?.tierOverride === true, "tier_override true when caller set true");

  // PDPA consent required → reject when missing
  const rNoConsent = await createClient(FIRM_A, actor, {
    name: "[clients-add verify] No consent",
    pdpaConsent: false,
  });
  check(!rNoConsent.ok && "error" in rNoConsent && rNoConsent.error === "pdpa_consent_required",
    "createClient rejects without PDPA consent");

  console.log("\n4. Referred_by linkage triggers referral chain update");
  // Need an existing seeded client as referrer.
  const referrer = await withFirm(FIRM_A, async (tx) =>
    (await tx.select({ id: clients.id, name: clients.name }).from(clients)
      .where(eq(clients.name, "Mr Tan")).limit(1))[0]);
  check(!!referrer, "found seeded 'Mr Tan' as referrer");
  if (referrer) {
    const r2 = await createClient(FIRM_A, actor, {
      name: "[clients-add verify] Referred Client",
      pdpaConsent: true,
    });
    check(r2.ok, "second client created");
    if (r2.ok && "clientId" in r2) {
      const refResult = await recordReferral(FIRM_A, r2.clientId, referrer.id, actor);
      check(refResult.ok, "recordReferral linkage ok");
      const linked = await withFirm(FIRM_A, async (tx) =>
        (await tx.select().from(clients).where(eq(clients.id, r2.clientId)))[0]);
      check(linked?.referredByClientId === referrer.id, "referred_by_client_id persisted");
    }
  }

  console.log("\n5. RLS: cross-firm isolation");
  // Firm B's withFirm GUC cannot read Firm A's newly-created client.
  const crossRead = await withFirm(FIRM_B, async (tx) =>
    tx.select({ id: clients.id }).from(clients).where(eq(clients.id, clientId)));
  check(crossRead.length === 0, "Firm B sees zero rows for Firm A's new client (RLS)");

  // event for client.created emitted, scoped firm_id
  const evt = await withFirm(FIRM_A, async (tx) =>
    tx.select().from(events).where(eq(events.subjectId, clientId)));
  check(evt.some((e) => e.name === "client.created"), "client.created event emitted");

  console.log("\n6. Permission: only owner / senior_designer / admin can create directly");
  check(hasPermission({ id: "u", role: "owner" }, "CLIENT_CREATE"),
    "owner can CLIENT_CREATE");
  check(hasPermission({ id: "u", role: "senior_designer" }, "CLIENT_CREATE"),
    "senior_designer can CLIENT_CREATE");
  check(hasPermission({ id: "u", role: "admin" }, "CLIENT_CREATE"),
    "admin can CLIENT_CREATE");
  check(!hasPermission({ id: "u", role: "designer" }, "CLIENT_CREATE"),
    "designer CANNOT CLIENT_CREATE");
  check(!hasPermission({ id: "u", role: "draftsperson" }, "CLIENT_CREATE"),
    "draftsperson CANNOT CLIENT_CREATE");
  check(!hasPermission({ id: "u", role: "site_supervisor" }, "CLIENT_CREATE"),
    "site_supervisor CANNOT CLIENT_CREATE");
  check(!hasPermission({ id: "u", role: "contractor_external" }, "CLIENT_CREATE"),
    "contractor_external CANNOT CLIENT_CREATE");
  check(Array.isArray((PERMISSIONS as Record<string, readonly string[]>).CLIENT_CREATE),
    "CLIENT_CREATE permission registered");

  // Cleanup
  await withFirm(FIRM_A, async (tx) => {
    await tx.delete(clients).where(eq(clients.name, "[clients-add verify] Direct Create"));
    await tx.delete(clients).where(eq(clients.name, "[clients-add verify] Referred Client"));
  });

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log(`ALL PASS (${process.exitCode ?? 0} fail)`); process.exitCode = 0; return; }
  console.log(`${failures.length} failure(s):`);
  for (const f of failures) console.log("  - " + f);
  process.exitCode = 1;
}

function fail() { process.exitCode = 1; }
main().catch((e) => { console.error(e); process.exitCode = 1; });
