/**
 * Slice multi-role-audit — Wave A + Wave B verification.
 *
 * Confirms:
 *  - SUPERVISOR_IF_ASSIGNED marker wired (per-permission positive +
 *    negative case via context.supervisorId).
 *  - WORK_PERMIT_EDIT firm-wide for site_supervisor.
 *  - DOCUMENT_VERSION_REPLACE granted for supervisor_if_assigned and
 *    draftsperson.
 *  - Dead permission removal (CLIENT_VIEW_ASSIGNED,
 *    FINANCIALS_VIEW_OWN_PROJECTS).
 *  - PERMISSIONS count is the expected post-removal total.
 *  - firms.visibility_model column exists with default 'firm_open'.
 *  - lib/auth/visibility-policy.md exists.
 *  - Seed inserts a draftsperson user per firm.
 *  - draftsperson can DOCUMENT_VERSION_REPLACE.
 *  - draftsperson Today view returns drawingsAndSpecs section payload
 *    (or empty arrays — valid shape).
 *  - Today hero pill row uses the responsive grid pattern.
 *  - Procurement sub-nav has overflow-x-auto.
 *  - Table component scrolls horizontally (min-w + overflow-x-auto).
 */

import "dotenv/config";
import { readFileSync, existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { sql as dsql, eq, and } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { users, firms } from "@/lib/db/schema";
import {
  PERMISSIONS, hasPermission, type Permission,
} from "@/lib/auth/permissions";
import { getTodayViewForUser } from "@/lib/db/queries/today-view";

const FIRM_A = "11111111-1111-1111-1111-111111111111";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

function readFile(p: string): string {
  return readFileSync(resolve(process.cwd(), p), "utf8");
}

async function main() {
  console.log("=== Slice multi-role-audit verification ===\n");

  // ── 1-5. Permission matrix changes ──
  console.log("1. SUPERVISOR_IF_ASSIGNED marker wired in hasPermission");
  check(
    hasPermission(
      { id: "s1", role: "site_supervisor" },
      "TOUCHPOINT_MANAGE",
      { supervisorId: "s1" },
    ) === true,
    "site_supervisor + supervisorId=self → TOUCHPOINT_MANAGE allowed",
  );
  check(
    hasPermission(
      { id: "s1", role: "site_supervisor" },
      "TOUCHPOINT_MANAGE",
      { supervisorId: "s2" },
    ) === false,
    "site_supervisor + supervisorId=other → TOUCHPOINT_MANAGE denied",
  );

  console.log("\n2. WORK_PERMIT_EDIT firm-wide for site_supervisor");
  check(
    hasPermission({ id: "s1", role: "site_supervisor" }, "WORK_PERMIT_EDIT") === true,
    "site_supervisor → WORK_PERMIT_EDIT allowed (firm-wide grant per workers-list scoping note)",
  );

  console.log("\n3. DOCUMENT_VERSION_REPLACE supervisor_if_assigned + draftsperson");
  check(
    hasPermission(
      { id: "s1", role: "site_supervisor" },
      "DOCUMENT_VERSION_REPLACE",
      { supervisorId: "s1" },
    ) === true,
    "site_supervisor + supervisorId=self → DOCUMENT_VERSION_REPLACE allowed",
  );
  check(
    hasPermission(
      { id: "s1", role: "site_supervisor" },
      "DOCUMENT_VERSION_REPLACE",
      { supervisorId: "s2" },
    ) === false,
    "site_supervisor + supervisorId=other → DOCUMENT_VERSION_REPLACE denied",
  );
  check(
    hasPermission({ id: "d1", role: "draftsperson" }, "DOCUMENT_VERSION_REPLACE") === true,
    "draftsperson → DOCUMENT_VERSION_REPLACE allowed (firm-wide per B2)",
  );

  // ── 6-7. Dead permission cleanup ──
  console.log("\n4. CLIENT_VIEW_ASSIGNED removed from PERMISSIONS keys");
  const keys = Object.keys(PERMISSIONS) as Permission[];
  check(
    !(keys as string[]).includes("CLIENT_VIEW_ASSIGNED"),
    "CLIENT_VIEW_ASSIGNED no longer present",
  );

  console.log("\n5. FINANCIALS_VIEW_OWN_PROJECTS removed from PERMISSIONS keys");
  check(
    !(keys as string[]).includes("FINANCIALS_VIEW_OWN_PROJECTS"),
    "FINANCIALS_VIEW_OWN_PROJECTS no longer present",
  );

  console.log("\n6. Permission count adjusted (84 keys after removing 2 dead)");
  // Prior count was 86 keys (88 pre-slice 3 minus quirks). Removing
  // CLIENT_VIEW_ASSIGNED + FINANCIALS_VIEW_OWN_PROJECTS leaves 84.
  check(keys.length === 84, `expected 84 keys, got ${keys.length}`);

  // ── 8-9. visibility_model column + policy md ──
  console.log("\n7. firms.visibility_model column exists with default 'firm_open'");
  type ColRow = { column_default: string; is_nullable: string; data_type: string };
  const colInfoRaw = await db.execute(dsql`
    SELECT column_default, is_nullable, data_type
    FROM information_schema.columns
    WHERE table_name = 'firms' AND column_name = 'visibility_model'
  `);
  const colRows: ColRow[] = Array.isArray(colInfoRaw)
    ? (colInfoRaw as unknown as ColRow[])
    : ((colInfoRaw as unknown as { rows?: ColRow[] }).rows ?? []);
  check(colRows.length === 1, "visibility_model column exists");
  if (colRows.length === 1) {
    const { column_default, is_nullable, data_type } = colRows[0]!;
    check(data_type === "text", `data_type=text (got ${data_type})`);
    check(is_nullable === "NO", `NOT NULL (got is_nullable=${is_nullable})`);
    check(
      typeof column_default === "string" && column_default.includes("firm_open"),
      `default = 'firm_open' (got ${column_default})`,
    );
  }

  console.log("\n8. lib/auth/visibility-policy.md exists");
  const policyPath = resolve(process.cwd(), "lib/auth/visibility-policy.md");
  check(existsSync(policyPath), "policy md file exists");
  if (existsSync(policyPath)) {
    const sz = statSync(policyPath).size;
    check(sz > 200, `non-trivial size (${sz} bytes)`);
  }

  // ── 10-11. Draftsperson seed + DOCUMENT_VERSION_REPLACE ──
  console.log("\n9. Seed produces 1 draftsperson per firm");
  const allFirms = await db.select({ id: firms.id, slug: firms.slug }).from(firms);
  let firmDraftspersonOk = 0;
  for (const f of allFirms) {
    const [u] = await db.select({ id: users.id, email: users.email })
      .from(users).where(and(eq(users.firmId, f.id), eq(users.role, "draftsperson")));
    if (u) firmDraftspersonOk++;
  }
  check(
    firmDraftspersonOk === allFirms.length && allFirms.length > 0,
    `${firmDraftspersonOk}/${allFirms.length} firms have a draftsperson`,
  );

  console.log("\n10. draftsperson Today view returns drawingsAndSpecs payload");
  const [draftsperson] = await db.select({ id: users.id, firmId: users.firmId })
    .from(users).where(and(eq(users.firmId, FIRM_A), eq(users.role, "draftsperson")));
  if (draftsperson) {
    const view = await getTodayViewForUser(draftsperson.firmId, draftsperson.id, "draftsperson");
    check(
      view.drawingsAndSpecs !== undefined,
      "drawingsAndSpecs section present on draftsperson Today view",
    );
    if (view.drawingsAndSpecs) {
      check(
        Array.isArray(view.drawingsAndSpecs.drawingTasks),
        "drawingTasks is an array",
      );
      check(
        Array.isArray(view.drawingsAndSpecs.drawingDocsByProject),
        "drawingDocsByProject is an array",
      );
    }
  } else {
    check(false, "draftsperson user found in firm A");
  }

  // ── 12-15. Mobile A3 ──
  console.log("\n11. Today hero pill row uses responsive grid (M1)");
  const todayPage = readFile("app/dashboard/today/page.tsx");
  check(
    todayPage.includes("grid-cols-2") && todayPage.includes("sm:flex"),
    "today/page.tsx uses 'grid-cols-2 ... sm:flex' on hero pill row",
  );

  console.log("\n12. Procurement sub-nav scrolls horizontally (M2)");
  const procurement = readFile("app/dashboard/procurement/layout.tsx");
  check(
    procurement.includes("overflow-x-auto"),
    "procurement layout uses overflow-x-auto on sub-nav",
  );

  console.log("\n13. Table component scrolls horizontally (M3)");
  const tableUi = readFile("components/ui/table.tsx");
  check(
    tableUi.includes("overflow-x-auto") && tableUi.includes("min-w-["),
    "Table wrapper uses overflow-x-auto + inner table has min-w-[…]",
  );

  // ── 14. Today refresh button uses router.refresh ──
  console.log("\n14. Today refresh button uses router.refresh (O-M1)");
  const refresh = readFile("app/dashboard/today/_sections/refresh-button.tsx");
  check(
    refresh.includes("router.refresh()"),
    "refresh-button.tsx invokes router.refresh()",
  );

  // ── 15. Migration 0025 file exists ──
  console.log("\n15. Migration 0025_visibility_policy.sql exists (B1)");
  const migrationPath = resolve(process.cwd(), "drizzle/migrations/0025_visibility_policy.sql");
  check(existsSync(migrationPath), "migration file present");
  if (existsSync(migrationPath)) {
    const text = readFileSync(migrationPath, "utf8");
    check(
      text.includes("ADD COLUMN visibility_model") && text.includes("'firm_open'"),
      "migration adds visibility_model column with firm_open default",
    );
  }

  console.log("\n=== Summary ===");
  if (failures.length === 0) {
    console.log("ALL PASS");
    process.exit(0);
  } else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("UNCAUGHT", e);
  process.exit(1);
});
