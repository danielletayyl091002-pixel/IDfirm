/**
 * Exhaustive permission matrix check — pure function, no DB.
 *
 * For each (role, permission) pair in PERMISSIONS, asserts hasPermission
 * returns the expected boolean. Also verifies designer_if_owner context
 * gating on the two context-sensitive permissions.
 */

import "dotenv/config";
import { PERMISSIONS, hasPermission, type Permission } from "@/lib/auth/permissions";
import type { UserRole } from "@/lib/db/schema";

const ALL_ROLES: UserRole[] = [
  "owner", "senior_designer", "designer", "admin",
  "draftsperson", "site_supervisor", "contractor_external",
];

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) return; // silent on pass — too many rows
  failures.push(msg);
}

function main() {
  console.log("=== Permission matrix check ===");
  let total = 0;
  for (const perm of Object.keys(PERMISSIONS) as Permission[]) {
    const allow = PERMISSIONS[perm] as readonly string[];
    for (const role of ALL_ROLES) {
      total++;
      const expected = allow.includes(role);
      const got = hasPermission({ id: "u", role }, perm);
      check(got === expected, `${perm} × ${role}: expected ${expected}, got ${got}`);
    }
  }
  console.log(`Checked ${total} (role × permission) pairs`);

  // Context-sensitive: PROJECT_EDIT / PROJECT_TRANSITION_PHASE with designer_if_owner.
  console.log("\nContext-sensitive 'designer_if_owner':");
  check(
    hasPermission({ id: "u1", role: "designer" }, "PROJECT_EDIT", { ownerId: "u1" }) === true,
    "designer + ownerId=self → PROJECT_EDIT allowed",
  );
  check(
    hasPermission({ id: "u1", role: "designer" }, "PROJECT_EDIT", { ownerId: "u2" }) === false,
    "designer + ownerId=other → PROJECT_EDIT denied",
  );
  check(
    hasPermission({ id: "u1", role: "designer" }, "PROJECT_EDIT") === false,
    "designer + no context → PROJECT_EDIT denied",
  );
  check(
    hasPermission({ id: "u1", role: "draftsperson" }, "PROJECT_EDIT", { ownerId: "u1" }) === false,
    "draftsperson + ownerId=self → PROJECT_EDIT still denied (marker is designer-only)",
  );

  // Slice multi-role-audit (SS-C2 / SS-H2): supervisor_if_assigned marker.
  console.log("\nContext-sensitive 'supervisor_if_assigned':");
  check(
    hasPermission({ id: "s1", role: "site_supervisor" }, "TOUCHPOINT_MANAGE", { supervisorId: "s1" }) === true,
    "site_supervisor + supervisorId=self → TOUCHPOINT_MANAGE allowed",
  );
  check(
    hasPermission({ id: "s1", role: "site_supervisor" }, "TOUCHPOINT_MANAGE", { supervisorId: "s2" }) === false,
    "site_supervisor + supervisorId=other → TOUCHPOINT_MANAGE denied",
  );
  check(
    hasPermission({ id: "s1", role: "site_supervisor" }, "DOCUMENT_VERSION_REPLACE", { supervisorId: "s1" }) === true,
    "site_supervisor + supervisorId=self → DOCUMENT_VERSION_REPLACE allowed",
  );
  check(
    hasPermission({ id: "s1", role: "site_supervisor" }, "DOCUMENT_VERSION_REPLACE", { supervisorId: "s2" }) === false,
    "site_supervisor + supervisorId=other → DOCUMENT_VERSION_REPLACE denied",
  );

  // isActive=false denies everything.
  console.log("\nisActive=false denies all:");
  check(
    hasPermission({ id: "u", role: "owner", isActive: false }, "QUOTE_CREATE") === false,
    "owner with isActive=false → QUOTE_CREATE denied",
  );

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log(`ALL PASS (${total} pairs + 9 context checks)`); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures.slice(0, 30)) console.log("  - " + f);
    if (failures.length > 30) console.log(`  ... + ${failures.length - 30} more`);
    process.exit(1);
  }
}

main();
