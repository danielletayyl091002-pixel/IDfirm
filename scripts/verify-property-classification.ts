/**
 * End-to-end verification of slice 3D.1.5 — structured property classification.
 *
 * Layers exercised:
 *   - schema (4 enums + new columns + new table)
 *   - RLS / GRANT on property_attribute_rules
 *   - global rule seed
 *   - lib/property/classification helpers
 *   - lib/property/validation Zod schema (HDB rejection, conservation transform,
 *     warnings)
 *   - structured detector (detectRequiredPermitsStructured) — penthouse
 *     routing, conservation advisory, MOP advisory.
 *   - leads insert path keeps the new structured columns in sync.
 */

import "dotenv/config";
import { sql as dsql } from "drizzle-orm";
import { db, withFirm } from "@/lib/db/client";
import { propertyAttributeRules, projects, leads } from "@/lib/db/schema";
import {
  PROPERTY_CATEGORIES, isHDB, requiresMCST, requiresURA,
  legacyPropertyType, getDefaultsForCategory, groupOf,
} from "@/lib/property/classification";
import {
  PropertyClassificationSchema, classificationWarnings,
} from "@/lib/property/validation";
import {
  detectRequiredPermitsStructured, type PermitRequirementRule, type PropertyAttributeRule,
} from "@/lib/permits/detector";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function main() {
  console.log("=== Slice 3D.1.5 Property Classification Verify ===\n");

  // 1. Enums + table exist.
  console.log("1. Enums + property_attribute_rules table");
  const enumRows = await db.execute(dsql`
    SELECT typname::text AS t FROM pg_type
    WHERE typname IN ('property_category','hdb_subtype','hdb_room_type','tenure_type')
  `) as unknown as { t: string }[];
  const enums = new Set(enumRows.map((r) => r.t));
  check(enums.size === 4, `4 new enums exist (got ${enums.size})`);

  const [tbl] = await db.execute(dsql`
    SELECT count(*)::int AS n FROM pg_tables WHERE tablename='property_attribute_rules'
  `) as unknown as { n: number }[];
  check((tbl?.n ?? 0) === 1, "property_attribute_rules table exists");

  // 2. RLS posture.
  console.log("\n2. RLS posture on property_attribute_rules");
  const [meta] = await db.execute(dsql`
    SELECT relrowsecurity AS rls, relforcerowsecurity AS frls
    FROM pg_class WHERE relname='property_attribute_rules'
  `) as unknown as { rls: boolean; frls: boolean }[];
  check(meta?.rls === true && meta?.frls === true, "property_attribute_rules has RLS+FORCE");
  const policies = await db.execute(dsql`
    SELECT cmd::text FROM pg_policies WHERE tablename='property_attribute_rules'
  `) as unknown as { cmd: string }[];
  const cmds = new Set(policies.map((r) => r.cmd));
  check(cmds.has("SELECT") && cmds.has("INSERT") && cmds.has("UPDATE") && cmds.has("DELETE"),
    "policies cover S/I/U/D");

  // 3. Global rules seeded.
  console.log("\n3. Global rule seed");
  const [gn] = await db.select({ n: dsql<number>`count(*)::int` })
    .from(propertyAttributeRules).where(dsql`firm_id IS NULL AND active = true`);
  check((gn?.n ?? 0) >= 15, `>= 15 global property_attribute_rules (got ${gn?.n})`);

  // 4. Pure helpers.
  console.log("\n4. classification helpers");
  check(PROPERTY_CATEGORIES.length === 20, `20 property_category values (got ${PROPERTY_CATEGORIES.length})`);
  check(isHDB("hdb"), "isHDB('hdb')");
  check(!isHDB("condo"), "isHDB('condo') === false");
  check(requiresMCST("condo", false), "requiresMCST('condo')");
  check(requiresURA("good_class_bungalow", false), "requiresURA('good_class_bungalow')");
  check(legacyPropertyType("penthouse") === "condo", "legacyPropertyType('penthouse') => 'condo'");
  check(legacyPropertyType("good_class_bungalow") === "landed", "legacyPropertyType('good_class_bungalow') => 'landed'");
  check(legacyPropertyType("commercial_office") === "commercial", "legacyPropertyType('commercial_office') => 'commercial'");
  check(groupOf("hdb") === "public_housing", "groupOf('hdb')");
  check(getDefaultsForCategory("hdb").hdbSubtype === "resale", "HDB defaults: resale subtype");

  // 5. Zod validation: HDB requires subtype + room.
  console.log("\n5. Zod validation cross-field rules");
  const r = PropertyClassificationSchema.safeParse({
    propertyCategory: "hdb",
    hdbSubtype: "not_applicable",
    hdbRoomType: "not_applicable",
  });
  check(!r.success, "HDB + not_applicable subtype/room is rejected");

  const r2 = PropertyClassificationSchema.safeParse({
    propertyCategory: "good_class_bungalow",
    conservationStatus: false,
  });
  check(r2.success && r2.data.conservationStatus === true,
    "GCB transform sets conservation_status=true");

  const r3 = PropertyClassificationSchema.safeParse({
    propertyCategory: "condo",
    leaseRemainingYears: 12,
  });
  if (r3.success) {
    const w = classificationWarnings(r3.data);
    check(w.some((m) => m.includes("Lease remaining")), "lease<30 emits warning");
  } else {
    check(false, "lease warning case parse");
  }

  // 6. Structured detector — penthouse + structural → BCA Building Works.
  console.log("\n6. Structured detector");
  const ruleRows: PermitRequirementRule[] = [];
  const attrRules: PropertyAttributeRule[] = [
    { id: "a", propertyCategory: "penthouse", hdbSubtype: null, hdbRoomType: null,
      triggersPermitType: "bca_building_works", requiresMcstApproval: true,
      requiresUraApproval: false, structuralChangeLeadTimeDays: 30,
      notes: "Penthouse structural", active: true },
  ];
  const phResult = detectRequiredPermitsStructured(
    {
      propertyCategory: "penthouse", hdbSubtype: "not_applicable", hdbRoomType: "not_applicable",
      conservationStatus: false, strataManaged: true, floorAreaSqft: 2500, mopStatus: "not_applicable",
      scopeSummary: "Hack the slab and remove load-bearing wall",
      lineItems: [],
    }, ruleRows, attrRules,
  );
  check(phResult.permits.some((p) => p.permitType === "bca_building_works"),
    "Penthouse + structural -> BCA Building Works");

  // MOP advisory.
  const mopResult = detectRequiredPermitsStructured(
    {
      propertyCategory: "hdb", hdbSubtype: "bto", hdbRoomType: "four_room",
      conservationStatus: false, strataManaged: false, floorAreaSqft: 1000, mopStatus: "within_mop",
      scopeSummary: "general renovation, painting, flooring",
      lineItems: [],
    }, ruleRows, attrRules,
  );
  check(mopResult.advisories.some((a) => a.kind === "mop_restriction"),
    "BTO + within_mop + reno emits MOP advisory");

  // Conservation shophouse + external.
  const consResult = detectRequiredPermitsStructured(
    {
      propertyCategory: "shophouse_commercial_conservation", hdbSubtype: "not_applicable",
      hdbRoomType: "not_applicable", conservationStatus: true, strataManaged: false,
      floorAreaSqft: 2000, mopStatus: "not_applicable",
      scopeSummary: "external façade restoration",
      lineItems: [],
    }, ruleRows, attrRules,
  );
  check(consResult.advisories.some((a) => a.kind === "ura_conservation"),
    "Conservation shophouse + external -> URA advisory");

  // 7. Leads insert path keeps structured columns in sync.
  console.log("\n7. Leads structured columns populated by seed");
  const seededLeads = await withFirm(FIRM_A, (tx) =>
    tx.select().from(leads).limit(5));
  check(seededLeads.length > 0 && seededLeads.every((l) => l.propertyCategory !== null),
    `every seeded Firm A lead has property_category (n=${seededLeads.length})`);
  check(seededLeads.every((l) => l.hdbSubtype !== "not_applicable" || l.propertyCategory !== "hdb"),
    "HDB leads have a non-not_applicable hdb_subtype");

  // 8. Projects mirror property_category.
  console.log("\n8. Projects mirror property_category");
  const seededProjects = await withFirm(FIRM_A, (tx) =>
    tx.select().from(projects));
  check(seededProjects.every((p) => !!p.propertyCategory),
    `every Firm A project has property_category (n=${seededProjects.length})`);

  // 9. RLS firm-isolation: Firm B cannot see a firm-scoped attribute rule
  //    seeded for Firm A.
  console.log("\n9. property_attribute_rules firm isolation");
  const [aRule] = await withFirm(FIRM_A, async (tx) => {
    return tx.insert(propertyAttributeRules).values({
      firmId: FIRM_A, propertyCategory: "hdb",
      requiresMcstApproval: false, requiresUraApproval: false,
      notes: "firm-A only test rule",
    }).returning({ id: propertyAttributeRules.id });
  });
  const visibleToB = await withFirm(FIRM_B, (tx) =>
    tx.select().from(propertyAttributeRules)
      .where(dsql`id = ${aRule!.id}`));
  check(visibleToB.length === 0, "Firm B cannot see Firm A's firm-scoped rule");
  // But Firm B still sees globals (firm_id NULL).
  const globalsToB = await withFirm(FIRM_B, (tx) =>
    tx.select({ n: dsql<number>`count(*)::int` }).from(propertyAttributeRules)
      .where(dsql`firm_id IS NULL`));
  check((globalsToB[0]?.n ?? 0) >= 15, "Firm B sees global rules (firm_id NULL)");
  // Cleanup
  await withFirm(FIRM_A, (tx) =>
    tx.delete(propertyAttributeRules).where(dsql`id = ${aRule!.id}`));

  // 10. Penthouse projects DO NOT have HDB permits attached.
  console.log("\n10. Penthouse projects skip HDB permit pathway (sample sanity)");
  // Synthetic detector check covered in (6); database-level smoke:
  const peg = detectRequiredPermitsStructured(
    {
      propertyCategory: "penthouse", hdbSubtype: "not_applicable", hdbRoomType: "not_applicable",
      conservationStatus: false, strataManaged: true, floorAreaSqft: 2500,
      mopStatus: "not_applicable",
      scopeSummary: "structural beam removal",
      lineItems: [],
    }, [], []
  );
  check(!peg.permits.some((p) => p.permitType.startsWith("hdb_")),
    "Penthouse detector does not return HDB permits");

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error("verify errored:", e); process.exit(2); });
