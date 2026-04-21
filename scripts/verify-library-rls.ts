/**
 * End-to-end RLS verification for the Library slice.
 *
 * Mirrors the real request path: every DB access goes through withFirm()
 * — the same wrapper the server actions and API routes use. CSV export is
 * verified by calling listAllMaterialsForExport + serializeMaterialsCsv,
 * which is exactly what app/api/library/export/route.ts does after
 * resolving the session; the only thing skipped is the HTTP/cookie layer.
 */

import "dotenv/config";
import { MaterialInputSchema } from "@/lib/validation/material";
import {
  createMaterial,
  deleteMaterial,
  listMaterials,
  listAllMaterialsForExport,
} from "@/lib/db/queries/materials";
import { serializeMaterialsCsv } from "@/lib/csv/materials";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) {
    console.log(`  PASS  ${msg}`);
  } else {
    failures.push(msg);
    console.log(`  FAIL  ${msg}`);
  }
}

async function main() {
  const timestamp = Date.now();
  const testDescription = `TEST-FIRMA-ONLY-${timestamp}`;
  console.log(`Marker: ${testDescription}`);

  // 1 + 2. Login-as-Firm-A is equivalent to calling createMaterial(FIRM_A, ...)
  //        because withFirm(FIRM_A, ...) is what every server action does.
  console.log("\n[1/7] Create material as Firm A");
  const input = MaterialInputSchema.parse({
    category: "test",
    description: testDescription,
    unit: "pc",
    unitCostSgd: "9.99",
    markupPctBps: 3000,
    hdbApproved: false,
    tags: ["verify"],
  });
  const created = await createMaterial(FIRM_A, input);
  check(created?.id, `created material id is a UUID (got ${created?.id})`);

  // 3. Fetch as Firm A — marker must be visible.
  console.log("\n[2/7] List materials as Firm A (filtered by marker)");
  const firmAList = await listMaterials({ firmId: FIRM_A, search: testDescription });
  check(
    firmAList.rows.some((r) => r.id === created.id),
    "Firm A sees the newly created row",
  );

  // 4 + 5. Switch to Firm B and confirm invisibility.
  console.log("\n[3/7] List materials as Firm B (same marker)");
  const firmBList = await listMaterials({ firmId: FIRM_B, search: testDescription });
  check(firmBList.rows.length === 0, `Firm B sees 0 matching rows (saw ${firmBList.rows.length})`);
  check(
    !firmBList.rows.some((r) => r.id === created.id),
    "Firm B does NOT see Firm A's row by id",
  );

  // 6. CSV export as Firm B must not contain the marker.
  console.log("\n[4/7] CSV export as Firm B");
  const firmBRows = await listAllMaterialsForExport(FIRM_B);
  const firmBCsv = serializeMaterialsCsv(firmBRows);
  check(!firmBCsv.includes("TEST-FIRMA-ONLY"), "Firm B's CSV export does NOT contain 'TEST-FIRMA-ONLY'");
  check(!firmBCsv.includes(created.id), "Firm B's CSV export does NOT contain Firm A row's id");

  // Also verify Firm A's export DOES contain it (positive control).
  console.log("\n[5/7] CSV export as Firm A (positive control)");
  const firmARows = await listAllMaterialsForExport(FIRM_A);
  const firmACsv = serializeMaterialsCsv(firmARows);
  check(firmACsv.includes(testDescription), "Firm A's CSV export contains the marker");

  // 7. Delete the test row as Firm A and verify cleanup.
  console.log("\n[6/7] Delete as Firm A");
  const deleted = await deleteMaterial(FIRM_A, created.id);
  check(deleted === true, "deleteMaterial(FIRM_A, id) returns true");

  console.log("\n[7/7] Verify cleanup");
  const firmAListAfter = await listMaterials({ firmId: FIRM_A, search: testDescription });
  check(firmAListAfter.rows.length === 0, "Firm A no longer sees the row after delete");

  // Boundary check: attempting to delete from the wrong firm must quietly touch 0 rows.
  console.log("\n[bonus] Cross-firm delete attempt returns false (RLS silently filters)");
  const newCreated = await createMaterial(FIRM_A, input);
  const crossDelete = await deleteMaterial(FIRM_B, newCreated.id);
  check(crossDelete === false, "deleteMaterial(FIRM_B, firmA_row_id) returns false");
  await deleteMaterial(FIRM_A, newCreated.id); // real cleanup

  if (failures.length > 0) {
    console.error(`\n${failures.length} FAILURE(S):`);
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
  console.log("\nAll library RLS assertions passed.");
}

main().then(
  () => { process.exit(0); },
  (e) => { console.error(e); process.exit(2); },
);
