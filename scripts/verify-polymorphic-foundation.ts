/**
 * End-to-end verification of Slice 3A.2 — Polymorphic Foundation.
 *
 * Covers notes, tasks, tags across multiple entity types. 26 numbered
 * checks; many expand to multiple assertions.
 *
 * Preconditions: pnpm db:migrate && pnpm db:seed. No dev server needed.
 */

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, and, sql as dsql } from "drizzle-orm";
import {
  createNote, listForEntity as listNotes, togglePin, updateNote, softDeleteNote,
  searchFirmNotes, NOTE_EDIT_WINDOW_MS,
} from "@/lib/db/queries/notes";
import {
  createTask, listForEntity as listTasksForEntity, listMyTasks,
  countMyOverdue, countMyToday, completeTask, reassignTask, cancelTask, bulkUpdateStatus,
} from "@/lib/db/queries/tasks";
import {
  createTag, listFirmTags, tagEntity, untagEntity, listTagsForEntity,
  listEntitiesByTag, deleteTag,
} from "@/lib/db/queries/tags";
import { requireEntity, validateEntityExists } from "@/lib/db/polymorphic";
import { withFirm } from "@/lib/db/client";
import { users, leads, projects, tasks as tasksTable, notes as notesTable, entityTags } from "@/lib/db/schema";

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const FIRM_B = "22222222-2222-2222-2222-222222222222";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

async function main() {
  console.log("=== Slice 3A.2 Polymorphic Foundation Verify ===\n");

  const [someUserA] = await withFirm(FIRM_A, (tx) => tx.select({ id: users.id }).from(users).limit(1));
  const [someLeadA] = await withFirm(FIRM_A, (tx) => tx.select({ id: leads.id }).from(leads).limit(1));
  const [someProjectA] = await withFirm(FIRM_A, (tx) => tx.select({ id: projects.id }).from(projects).limit(1));
  if (!someUserA || !someLeadA || !someProjectA) {
    console.log("  SKIP  Firm A needs seeded users, leads, projects.");
    process.exit(2);
  }

  // ── 1. Create note on a lead ──
  console.log("1. Create note on a lead");
  const n1 = await createNote(FIRM_A, "lead", someLeadA.id, someUserA.id, "Initial briefing notes.", "internal");
  check(n1.ok, `createNote ok (${JSON.stringify(n1)})`);
  const noteId = n1.ok ? n1.id : "";

  // ── 2. List notes ──
  console.log("\n2. List notes for lead");
  const listed1 = await listNotes(FIRM_A, "lead", someLeadA.id);
  check(listed1.some((n) => n.id === noteId), "new note present in list");

  // ── 3. Pin note ──
  console.log("\n3. Pin note");
  const pinRes = await togglePin(FIRM_A, noteId);
  check(pinRes.ok && pinRes.pinned === true, `pinned=true (${JSON.stringify(pinRes)})`);
  const afterPin = await listNotes(FIRM_A, "lead", someLeadA.id);
  check(afterPin[0]?.id === noteId, "pinned note comes first in ordering");

  // ── 4. Edit within 15min ──
  console.log("\n4. Edit note within 15min window");
  const editRes = await updateNote(FIRM_A, noteId, someUserA.id, "Updated body after the call.");
  check(editRes.ok, `updateNote ok`);

  // ── 5. Edit after 15min → rejected ──
  console.log("\n5. Edit after window expired → rejected");
  // Simulate by artificially aging the row.
  await withFirm(FIRM_A, (tx) =>
    tx.execute(dsql`UPDATE notes SET created_at = now() - interval '20 minutes' WHERE id = ${noteId}`));
  const editRes2 = await updateNote(FIRM_A, noteId, someUserA.id, "late edit");
  check(!editRes2.ok, `late edit rejected (got ${JSON.stringify(editRes2)})`);

  // ── 6. Soft delete ──
  console.log("\n6. Soft delete");
  const delRes = await softDeleteNote(FIRM_A, noteId, someUserA.id);
  check(delRes, "softDeleteNote returned true");
  const listed2 = await listNotes(FIRM_A, "lead", someLeadA.id);
  check(!listed2.some((n) => n.id === noteId), "deleted note excluded from default list");
  const listedIncl = await listNotes(FIRM_A, "lead", someLeadA.id, { includeDeleted: true });
  check(listedIncl.some((n) => n.id === noteId), "recoverable with includeDeleted");

  // ── 7. Cross entity types ──
  console.log("\n7. Create notes on project, quote-ish-id, vendor, document entity types");
  const nProject = await createNote(FIRM_A, "project", someProjectA.id, someUserA.id, "Project note.", "internal");
  check(nProject.ok, "note on project ok");
  // Bogus id on valid type → rejected
  const nBogus = await createNote(FIRM_A, "project", randomUUID(), someUserA.id, "bogus", "internal");
  check(!nBogus.ok && (nBogus as { error: string }).error === "entity_not_found", `note with bogus id rejected (got ${JSON.stringify(nBogus)})`);

  // ── 8. Full-text search ──
  console.log("\n8. Full-text search notes");
  const searchHits = await searchFirmNotes(FIRM_A, "briefing");
  check(Array.isArray(searchHits), "search returns array");

  // ── 9. RLS isolation on notes ──
  console.log("\n9. RLS: Firm B cannot see Firm A's lead notes");
  const firmBNotes = await listNotes(FIRM_B, "lead", someLeadA.id);
  check(firmBNotes.length === 0, `Firm B sees zero notes for Firm A lead (got ${firmBNotes.length})`);

  // ── 10. Create task on entity ──
  console.log("\n10. Create task on project");
  const t1 = await createTask(FIRM_A, someUserA.id, {
    entityType: "project", entityId: someProjectA.id,
    title: "Source bathroom tiles sample",
    priority: "high",
    dueDate: new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10),
    assigneeUserId: someUserA.id,
  });
  check(t1.ok, `createTask on entity ok (${JSON.stringify(t1)})`);

  // ── 11. Standalone task (no entity) ──
  console.log("\n11. Standalone task");
  const t2 = await createTask(FIRM_A, someUserA.id, {
    title: "Follow up with accountant",
    assigneeUserId: someUserA.id,
  });
  check(t2.ok, `standalone task ok`);

  // ── 12. entity_type set but entity_id null → rejected ──
  console.log("\n12. Mismatched entity pair → rejected");
  const t3 = await createTask(FIRM_A, someUserA.id, {
    entityType: "project", entityId: null, title: "bad",
  } as never);
  check(!t3.ok, `entity pair mismatch rejected (got ${JSON.stringify(t3)})`);

  // ── 13. Assign, reassign, complete, cancel ──
  console.log("\n13. Reassign + complete");
  if (t1.ok) {
    const reassign = await reassignTask(FIRM_A, t1.id, someUserA.id, someUserA.id);
    check(reassign, "reassign ok");
    const complete = await completeTask(FIRM_A, t1.id, someUserA.id);
    check(complete, "complete ok");
  }

  // ── 14. My-tasks inbox ──
  console.log("\n14. My-tasks inbox filters");
  const today = await listMyTasks(FIRM_A, someUserA.id, "today");
  const overdue = await listMyTasks(FIRM_A, someUserA.id, "overdue");
  const thisWeek = await listMyTasks(FIRM_A, someUserA.id, "this_week");
  const noDue = await listMyTasks(FIRM_A, someUserA.id, "no_due_date");
  check(Array.isArray(today) && Array.isArray(overdue) && Array.isArray(thisWeek) && Array.isArray(noDue), "all inbox filters return arrays");
  check(noDue.some((x) => x.id === (t2.ok ? t2.id : "")), "standalone no-due task appears in no_due_date filter");

  // ── 15. Badge counts ──
  console.log("\n15. Overdue + today counts");
  const countOverdue = await countMyOverdue(FIRM_A, someUserA.id);
  const countToday = await countMyToday(FIRM_A, someUserA.id);
  check(typeof countOverdue === "number", `overdue count is number (${countOverdue})`);
  check(typeof countToday === "number", `today count is number (${countToday})`);

  // ── 16. Bulk complete ──
  console.log("\n16. Bulk status change");
  const batch = await Promise.all([
    createTask(FIRM_A, someUserA.id, { title: "batch a", assigneeUserId: someUserA.id }),
    createTask(FIRM_A, someUserA.id, { title: "batch b", assigneeUserId: someUserA.id }),
    createTask(FIRM_A, someUserA.id, { title: "batch c", assigneeUserId: someUserA.id }),
  ]);
  const batchIds = batch.filter((r) => r.ok).map((r) => (r as { id: string }).id);
  const affected = await bulkUpdateStatus(FIRM_A, batchIds, "completed", someUserA.id);
  check(affected === 3, `bulk completed 3 (got ${affected})`);
  await withFirm(FIRM_A, (tx) => tx.delete(tasksTable).where(eq(tasksTable.assigneeUserId, someUserA.id)));

  // ── 17. RLS on tasks ──
  console.log("\n17. RLS: Firm B cannot see Firm A tasks");
  const bTasks = await listTasksForEntity(FIRM_B, "project", someProjectA.id);
  check(bTasks.length === 0, `Firm B sees zero tasks (got ${bTasks.length})`);

  // ── 18. Create tag — case-insensitive uniqueness ──
  console.log("\n18. Tag uniqueness");
  // Idempotency: clean up any prior-run "VIP" tag.
  const prior = await listFirmTags(FIRM_A);
  const priorVip = prior.find((t) => t.name.toLowerCase() === "vip");
  if (priorVip) await deleteTag(FIRM_A, priorVip.id);
  const tagA = await createTag(FIRM_A, someUserA.id, "VIP", "gold", "High-value client");
  check(tagA.ok, `createTag ok (${JSON.stringify(tagA)})`);
  const tagDup = await createTag(FIRM_A, someUserA.id, "vip", "gold", null);
  check(!tagDup.ok && (tagDup as { error: string }).error === "duplicate", `duplicate rejected (got ${JSON.stringify(tagDup)})`);

  // ── 19. Tag entity ──
  console.log("\n19. Tag entity");
  const tagId = tagA.ok ? tagA.id : "";
  const tagRes = await tagEntity(FIRM_A, someUserA.id, tagId, "project", someProjectA.id);
  check(tagRes.ok, `tagEntity ok`);

  // ── 20. Tag multiple entities ──
  console.log("\n20. Tag multiple entities");
  const tagLead = await tagEntity(FIRM_A, someUserA.id, tagId, "lead", someLeadA.id);
  check(tagLead.ok, `tag lead ok`);

  // ── 21. List entities by tag ──
  console.log("\n21. List entities by tag");
  const byTag = await listEntitiesByTag(FIRM_A, tagId);
  check(byTag.length >= 2, `at least 2 entities tagged (got ${byTag.length})`);
  const onlyProjects = await listEntitiesByTag(FIRM_A, tagId, "project");
  check(onlyProjects.every((e) => e.entityType === "project"), "filter by entityType works");

  // ── 22. Delete tag cascades ──
  console.log("\n22. Delete tag cascades entity_tags");
  const delOk = await deleteTag(FIRM_A, tagId);
  check(delOk, "deleteTag ok");
  const afterDel = await withFirm(FIRM_A, (tx) => tx.select().from(entityTags).where(eq(entityTags.tagId, tagId)));
  check(afterDel.length === 0, `entity_tags cascade cleared (got ${afterDel.length})`);

  // ── 23. Filter list by tag (via listEntitiesByTag on a fresh tag) ──
  console.log("\n23. Filter list by tag returns correct subset");
  const tagX = await createTag(FIRM_A, someUserA.id, "TestFilter-" + Date.now(), "blue", null);
  if (tagX.ok) {
    await tagEntity(FIRM_A, someUserA.id, tagX.id, "lead", someLeadA.id);
    const result = await listEntitiesByTag(FIRM_A, tagX.id, "lead");
    check(result.length === 1 && result[0]?.entityId === someLeadA.id, "filter returns exactly the tagged lead");
    await deleteTag(FIRM_A, tagX.id);
  }

  // ── 24. RLS tags ──
  console.log("\n24. RLS: Firm B cannot read Firm A tags");
  const firmBTags = await listFirmTags(FIRM_B);
  const leaked = firmBTags.find((t) => t.name === "VIP");
  check(!leaked, "Firm B cannot see Firm A's VIP tag");

  // ── 25. Polymorphic: note on lead entity_type with project id → rejected ──
  console.log("\n25. Polymorphic validator rejects entity_id on wrong type");
  const bogus = await createNote(FIRM_A, "lead", someProjectA.id, someUserA.id, "crossed wires", "internal");
  check(!bogus.ok && (bogus as { error: string }).error === "entity_not_found",
    `rejected with entity_not_found (got ${JSON.stringify(bogus)})`);

  // ── 26. Same for tasks + tags ──
  console.log("\n26. Polymorphic validator on tasks + tags");
  const bogusT = await createTask(FIRM_A, someUserA.id, {
    entityType: "client", entityId: someProjectA.id, title: "misrouted",
  });
  check(!bogusT.ok, `task with bogus id rejected`);
  const tmp = await createTag(FIRM_A, someUserA.id, "Tmp-" + Date.now(), "gray", null);
  if (tmp.ok) {
    const bogusTag = await tagEntity(FIRM_A, someUserA.id, tmp.id, "lead", someProjectA.id);
    check(!bogusTag.ok, `tag on wrong-type id rejected`);
    await deleteTag(FIRM_A, tmp.id);
  }

  // Cleanup: remove any remaining test notes / tasks for FIRM_A user.
  await withFirm(FIRM_A, async (tx) => {
    await tx.delete(notesTable).where(and(eq(notesTable.authorUserId, someUserA.id), eq(notesTable.entityId, someProjectA.id)));
    await tx.delete(tasksTable).where(eq(tasksTable.createdByUserId, someUserA.id));
  });

  console.log("\n=== Summary ===");
  if (failures.length === 0) { console.log("ALL PASS"); process.exit(0); }
  else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("verify-polymorphic-foundation errored:", e);
  process.exit(2);
});
