/**
 * End-to-end verification of Polish Slice 2:
 *
 *   1. Bulk delete 3 materials (single tx)
 *   2. Bulk delete with 101 fake UUIDs → rejected with "too_many"
 *   3. Bulk delete with []                     → rejected with "empty"
 *   4. Bulk delete with a Firm B ID as Firm A  → RLS: 0 affected (no cross-firm bleed)
 *   5. Bulk HDB toggle on 3 materials
 *   6. Bulk category change on 3 materials
 *   7. Bulk soft-delete 3 documents (one event per row)
 *   8. Bulk route 3 documents to a project
 *   9. Bulk mark-read on inbound comms
 *
 * Uses library query functions directly to bypass the server-action
 * serialization frame (which requires a running Next.js server + cookie
 * session). Bulk actions in app dashboard actions files are thin wrappers
 * around these queries + parseBulkIds; validation is exercised separately
 * via parseBulkIds directly.
 *
 * Preconditions: pnpm db:migrate && pnpm db:seed. No dev server needed.
 */

import "dotenv/config";
import { randomUUID } from "node:crypto";
import {
  createMaterial, deleteMaterialsBulk,
  bulkUpdateMaterialHdbApproved, bulkUpdateMaterialCategory,
} from "@/lib/db/queries/materials";
import { softDeleteDocumentsBulk, bulkRouteDocumentsToProject, uploadDocument } from "@/lib/db/queries/documents";
import { sendOutboundMessage, bulkMarkCommsRead } from "@/lib/db/queries/comms";
import { parseBulkIds, BULK_MAX } from "@/lib/validation/bulk";
import { withFirm } from "@/lib/db/client";
import { materialItems, events, commsMessages, clients, projects } from "@/lib/db/schema";
import { and, eq, inArray } from "drizzle-orm";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function createMaterials(firmId: string, n: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const row = await createMaterial(firmId, {
      category: "finishes",
      sku: `TEST-${Date.now()}-${i}`,
      description: `Bulk test material ${i}`,
      unit: "m2",
      unitCostSgd: 1000,
      markupPctBps: 2000,
      vendor: null,
      leadTimeDays: null,
      hdbApproved: false,
      tags: [],
    });
    ids.push(row.id);
  }
  return ids;
}

async function main() {
  console.log("=== Polish Slice 2 Verify ===\n");

  // ── 1. Bulk delete 3 materials ────────────────────────────────────────
  console.log("1. Bulk delete 3 materials (single tx)");
  const ids1 = await createMaterials(FIRM_A, 3);
  const deleted1 = await deleteMaterialsBulk(FIRM_A, ids1);
  check(deleted1 === 3, `deleteMaterialsBulk returned 3 (got ${deleted1})`);
  const remaining1 = await withFirm(FIRM_A, (tx) =>
    tx.select().from(materialItems).where(inArray(materialItems.id, ids1)));
  check(remaining1.length === 0, "no rows remain for the 3 deleted ids");

  // ── 2. Count-limit enforcement ────────────────────────────────────────
  console.log("\n2. Bulk count limits via parseBulkIds");
  const tooMany = parseBulkIds(Array.from({ length: BULK_MAX + 1 }, () => randomUUID()));
  check(tooMany.ok === false && tooMany.error === "too_many", `101 ids → too_many (got ${JSON.stringify(tooMany)})`);

  const empty = parseBulkIds([]);
  check(empty.ok === false && empty.error === "empty", `[] → empty (got ${JSON.stringify(empty)})`);

  const badUuid = parseBulkIds(["not-a-uuid"]);
  check(badUuid.ok === false && badUuid.error === "validation", `bad UUID → validation (got ${JSON.stringify(badUuid)})`);

  const exactlyMax = parseBulkIds(Array.from({ length: BULK_MAX }, () => randomUUID()));
  check(exactlyMax.ok === true && exactlyMax.ids.length === BULK_MAX, `${BULK_MAX} ids → ok`);

  // ── 3. RLS isolation on bulk delete ───────────────────────────────────
  console.log("\n3. RLS: Firm A bulk-delete with Firm B ids touches 0 rows");
  const idsB = await createMaterials(FIRM_B, 2);
  const crossFirmDeleted = await deleteMaterialsBulk(FIRM_A, idsB);
  check(crossFirmDeleted === 0, `Firm A attempting to delete Firm B rows returned 0 (got ${crossFirmDeleted})`);
  const stillThere = await withFirm(FIRM_B, (tx) =>
    tx.select().from(materialItems).where(inArray(materialItems.id, idsB)));
  check(stillThere.length === 2, "Firm B rows still present after cross-firm attempt");
  await deleteMaterialsBulk(FIRM_B, idsB); // cleanup

  // ── 4. Bulk HDB toggle ────────────────────────────────────────────────
  console.log("\n4. Bulk HDB toggle");
  const ids4 = await createMaterials(FIRM_A, 3);
  const hdbOn = await bulkUpdateMaterialHdbApproved(FIRM_A, ids4, true);
  check(hdbOn === 3, "set hdbApproved=true on 3 rows");
  const hdbCheck = await withFirm(FIRM_A, (tx) =>
    tx.select({ id: materialItems.id, hdb: materialItems.hdbApproved })
      .from(materialItems).where(inArray(materialItems.id, ids4)));
  check(hdbCheck.every((r) => r.hdb === true), "all 3 rows have hdbApproved=true");
  await deleteMaterialsBulk(FIRM_A, ids4);

  // ── 5. Bulk category change ──────────────────────────────────────────
  console.log("\n5. Bulk category change");
  const ids5 = await createMaterials(FIRM_A, 3);
  const changed = await bulkUpdateMaterialCategory(FIRM_A, ids5, "fixtures");
  check(changed === 3, "changed 3 rows to 'fixtures'");
  const catCheck = await withFirm(FIRM_A, (tx) =>
    tx.select({ c: materialItems.category }).from(materialItems).where(inArray(materialItems.id, ids5)));
  check(catCheck.every((r) => r.c === "fixtures"), "all 3 rows in 'fixtures'");
  await deleteMaterialsBulk(FIRM_A, ids5);

  // ── 6. Bulk soft-delete documents + event emission ───────────────────
  console.log("\n6. Bulk soft-delete 3 documents emits 3 events");
  const docIds: string[] = [];
  for (let i = 0; i < 3; i++) {
    const res = await uploadDocument(FIRM_A, {
      input: {
        sourceChannel: "upload",
        docType: "other",
        association: { kind: "none" },
        mimeType: "text/plain",
        originalFilename: `slice2-test-${i}.txt`,
        sizeBytes: 8,
        notes: "slice2",
      },
      buffer: Buffer.from("test-doc"),
    });
    docIds.push(res.id);
  }
  const softDeleted = await softDeleteDocumentsBulk(FIRM_A, docIds, null);
  check(softDeleted === 3, `bulk soft-delete returned 3 (got ${softDeleted})`);
  const evs = await withFirm(FIRM_A, (tx) =>
    tx.select().from(events).where(and(eq(events.name, "document.deleted"), inArray(events.subjectId, docIds))));
  check(evs.length === 3, `3 document.deleted events emitted (got ${evs.length})`);

  // ── 7. Bulk route documents to a project ─────────────────────────────
  console.log("\n7. Bulk route documents to a project");
  const [anyProject] = await withFirm(FIRM_A, (tx) => tx.select({ id: projects.id }).from(projects).limit(1));
  if (!anyProject) {
    console.log("  SKIP  no projects seeded for Firm A");
  } else {
    const freshDocIds: string[] = [];
    for (let i = 0; i < 2; i++) {
      const res = await uploadDocument(FIRM_A, {
        input: {
          sourceChannel: "upload",
          docType: "other",
          association: { kind: "none" },
          mimeType: "text/plain",
          originalFilename: `route-test-${i}.txt`,
          sizeBytes: 8,
          notes: "slice2",
        },
        buffer: Buffer.from("test-doc"),
      });
      freshDocIds.push(res.id);
    }
    const routed = await bulkRouteDocumentsToProject(FIRM_A, freshDocIds, anyProject.id);
    check(routed === 2, `routed 2 docs (got ${routed})`);
    // cleanup
    await softDeleteDocumentsBulk(FIRM_A, freshDocIds, null);
  }

  // ── 8. Bulk mark-read on inbound comms ───────────────────────────────
  console.log("\n8. Bulk mark-read on inbound comms (only inbound flipped)");
  const [anyClient] = await withFirm(FIRM_A, (tx) => tx.select({ id: clients.id }).from(clients).limit(1));
  if (!anyClient) {
    console.log("  SKIP  no clients seeded for Firm A");
  } else {
    // Insert two inbound rows directly (sendOutboundMessage only builds
    // outbound). Bypass by raw insert in tx.
    const inboundIds = await withFirm(FIRM_A, async (tx) => {
      const out: string[] = [];
      for (let i = 0; i < 2; i++) {
        const [r] = await tx.insert(commsMessages).values({
          firmId: FIRM_A,
          clientId: anyClient.id,
          direction: "inbound",
          channel: "portal",
          subject: "slice2 test",
          body: "hi",
          status: "delivered",
        }).returning({ id: commsMessages.id });
        out.push(r!.id);
      }
      return out;
    });
    // One outbound — bulk mark-read should NOT flip this one.
    const outbound = await sendOutboundMessage(FIRM_A, {
      clientId: anyClient.id,
      channel: "phone_note",
      subject: "outbound that must stay sent",
      body: "do not flip me",
    });
    const mixed = [...inboundIds, outbound.id];
    const readCount = await bulkMarkCommsRead(FIRM_A, mixed);
    check(readCount === 2, `marked 2 inbound as read, ignored 1 outbound (got ${readCount})`);
    const finalStatuses = await withFirm(FIRM_A, (tx) =>
      tx.select({ id: commsMessages.id, dir: commsMessages.direction, status: commsMessages.status })
        .from(commsMessages).where(inArray(commsMessages.id, mixed)));
    const inboundAllRead = finalStatuses.filter((r) => r.dir === "inbound").every((r) => r.status === "read");
    const outboundStillSent = finalStatuses.find((r) => r.dir === "outbound")?.status === "sent";
    check(inboundAllRead, "both inbound are status='read'");
    check(outboundStillSent, "outbound still has status='sent' (not flipped)");
    // cleanup
    await withFirm(FIRM_A, (tx) => tx.delete(commsMessages).where(inArray(commsMessages.id, mixed)));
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
  console.error("verify-polish-slice-2 errored:", e);
  process.exit(2);
});
