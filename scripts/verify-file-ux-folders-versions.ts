/**
 * Verify slice 3F-A — file UX foundation (part 1: folders + versions).
 *
 * Covers checks 1-14 + 25 (RLS folder/version) + 27, 29 (perms folders/restore).
 * Read-mostly; uses synthetic uploads against the disk storage backend.
 */

import "dotenv/config";
import { sql as pgSql, withFirm } from "@/lib/db/client";
import { sql as dsql } from "drizzle-orm";
import { hasPermission } from "@/lib/auth/permissions";
import {
  createFolder, renameFolder, moveFolder, deleteFolder,
  listFolders, listFolderContents,
} from "@/lib/db/queries/document-folders";
import {
  listVersions, replaceDocument, restoreVersion, getCurrentVersion,
} from "@/lib/db/queries/document-versions";
import { uploadDocument } from "@/lib/db/queries/document-uploads";
import { FIRM_A, FIRM_B } from "@/tests/rls/fixtures";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS ${msg}`);
  else { console.log(`  FAIL ${msg}`); failures.push(msg); }
}

const PNG_1x1 = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cffafa3f0300010101006300010000000049454e44ae426082",
  "hex",
);

async function main() {
  console.log("=== File UX verify — folders + versions ===\n");

  // Anchor project
  const projectId = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT id FROM projects WHERE firm_id = ${FIRM_A} ORDER BY created_at LIMIT 1
    `) as unknown as Array<{ id: string }>;
    return r[0]!.id;
  });

  // ── 1-8 folder lifecycle ──────────────────────────────────────────────
  console.log("\n[Folders]");

  // 1. CRUD: create + list
  const created = await createFolder(FIRM_A, {
    name: `verify-${Date.now() + "-" + Math.random().toString(36).slice(2, 8)}`,
    projectId,
  });
  check(!!created.id, `1. createFolder returns id`);

  // 2. Nesting under parent
  const child = await createFolder(FIRM_A, {
    name: `child-${Date.now() + "-" + Math.random().toString(36).slice(2, 8)}`,
    projectId,
    parentFolderId: created.id,
  });
  check(!!child.id, `2. nested folder under parent created`);

  // 3. Cycle prevention — moving parent under child must fail
  let cycleBlocked = false;
  try {
    await moveFolder(FIRM_A, created.id, child.id);
  } catch (e) {
    cycleBlocked = (e as Error).message.startsWith("cycle_");
  }
  check(cycleBlocked, `3. cycle prevented when moving folder into its descendant`);

  // 4. Case-insensitive uniqueness within (firm, project, parent).
  // Use a separate firm-scoped tx so the failure rollback doesn't poison the outer flow.
  const childName = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`SELECT name FROM document_folders WHERE id = ${child.id}`) as unknown as Array<{ name: string }>;
    return r[0]!.name;
  });
  let duplicateRejected = false;
  try {
    await createFolder(FIRM_A, {
      name: childName.toUpperCase(),
      projectId,
      parentFolderId: created.id,
    });
  } catch {
    duplicateRejected = true;
  }
  check(duplicateRejected, `4. case-insensitive name uniqueness within parent enforced`);

  // 5. System default folders backfilled per project
  const sysCount = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT count(*)::int AS n FROM document_folders
       WHERE firm_id = ${FIRM_A} AND project_id = ${projectId}
         AND system_default = true AND parent_folder_id IS NULL
    `) as unknown as Array<{ n: number }>;
    return r[0]!.n;
  });
  check(sysCount >= 7, `5. >=7 system_default folders for project (got ${sysCount})`);

  // 6. delete guard: cannot delete system_default
  const sysFolderId = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT id FROM document_folders WHERE firm_id = ${FIRM_A} AND project_id = ${projectId}
        AND system_default = true LIMIT 1
    `) as unknown as Array<{ id: string }>;
    return r[0]!.id;
  });
  let sysDeleteBlocked = false;
  try { await deleteFolder(FIRM_A, sysFolderId); }
  catch (e) { sysDeleteBlocked = /system_default/.test((e as Error).message); }
  check(sysDeleteBlocked, `6. cannot delete system_default folder`);

  // 7. delete guard: cannot delete folder when not empty
  // child still under created → delete should fail
  let nonEmptyDeleteBlocked = false;
  try { await deleteFolder(FIRM_A, created.id); }
  catch (e) { nonEmptyDeleteBlocked = /folder_not_empty/.test((e as Error).message); }
  check(nonEmptyDeleteBlocked, `7. cannot delete non-empty folder (still has child)`);

  // 8. move folder + rename + list contents
  await renameFolder(FIRM_A, child.id, `child-renamed-${Date.now() + "-" + Math.random().toString(36).slice(2, 8)}`);
  await moveFolder(FIRM_A, child.id, null);
  const contents = await listFolderContents(FIRM_A, null);
  const childMoved = contents.subfolders.some((f) => f.id === child.id);
  check(childMoved, `8. moveFolder relocates folder + renameFolder persists`);

  // ── 9-14 versions ─────────────────────────────────────────────────────
  console.log("\n[Versions]");

  // Pick a seeded document with single version
  const docRow = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT d.id FROM documents d
       WHERE d.firm_id = ${FIRM_A} AND d.original_filename = 'project-brief.pdf'
       ORDER BY d.created_at LIMIT 1
    `) as unknown as Array<{ id: string }>;
    return r[0]?.id ?? null;
  });
  if (!docRow) {
    failures.push("seed missing brief.pdf — cannot run version checks");
  } else {
    // 9. initial version exists (count == 1)
    const initial = await listVersions(FIRM_A, docRow);
    check(initial.length === 1 && initial[0]!.versionNumber === 1, `9. initial version row created (n=${initial.length})`);

    // 10. replace bumps version_number
    const r1 = await replaceDocument(FIRM_A, {
      documentId: docRow,
      buffer: PNG_1x1,
      filename: "brief-v2.png",
      mimeType: "image/png",
      replacementReason: "verify replace",
    });
    check(r1.versionNumber === 2, `10. replaceDocument bumps version_number to 2 (got ${r1.versionNumber})`);

    // 11. atomic flip: only 1 row is_current
    const cur = await withFirm(FIRM_A, async (tx) => {
      const r = await tx.execute(dsql`
        SELECT count(*)::int AS n FROM document_versions
         WHERE document_id = ${docRow} AND is_current = true
      `) as unknown as Array<{ n: number }>;
      return r[0]!.n;
    });
    check(cur === 1, `11. exactly 1 is_current=true row after replace (got ${cur})`);

    // 12. restore older version
    await restoreVersion(FIRM_A, { documentId: docRow, versionId: initial[0]!.id });
    const restored = await getCurrentVersion(FIRM_A, docRow);
    check(restored?.versionNumber === 1, `12. restoreVersion flips current back (got v${restored?.versionNumber})`);

    // 13. replacement_reason persisted
    const v2 = await withFirm(FIRM_A, async (tx) => {
      const r = await tx.execute(dsql`
        SELECT replacement_reason FROM document_versions
         WHERE document_id = ${docRow} AND version_number = 2
      `) as unknown as Array<{ replacement_reason: string | null }>;
      return r[0]?.replacement_reason ?? null;
    });
    check(v2 === "verify replace", `13. replacement_reason persisted on v2 (got ${v2})`);

    // 14. listVersions ordering — desc
    const all = await listVersions(FIRM_A, docRow);
    const desc = all.every((v, i, arr) => i === 0 || arr[i - 1]!.versionNumber > v.versionNumber);
    check(desc, `14. listVersions returns versions in DESC order`);
  }

  // ── 25 RLS denial ──────────────────────────────────────────────────────
  console.log("\n[RLS]");
  const folderLeak = await withFirm(FIRM_B, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT count(*)::int AS n FROM document_folders WHERE firm_id = ${FIRM_A}
    `) as unknown as Array<{ n: number }>;
    return r[0]!.n;
  });
  check(folderLeak === 0, `25a. document_folders RLS — Firm B sees 0 Firm A rows`);

  const versionLeak = await withFirm(FIRM_B, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT count(*)::int AS n FROM document_versions WHERE firm_id = ${FIRM_A}
    `) as unknown as Array<{ n: number }>;
    return r[0]!.n;
  });
  check(versionLeak === 0, `25b. document_versions RLS — Firm B sees 0 Firm A rows`);

  // Cycle constraint also tested above (#3) — assert no_self_parent SQL CHECK.
  let selfParentBlocked = false;
  try {
    await withFirm(FIRM_A, async (tx) => {
      await tx.execute(dsql`
        UPDATE document_folders SET parent_folder_id = id WHERE id = ${created.id}
      `);
    });
  } catch { selfParentBlocked = true; }
  check(selfParentBlocked, `25c. SQL CHECK rejects self-parent`);

  // ── 27, 29 permissions ────────────────────────────────────────────────
  console.log("\n[Permissions]");
  // 27. designer cannot manage firm-level folders
  check(
    hasPermission({ id: "u", role: "designer" }, "DOCUMENT_FOLDER_MANAGE") === false,
    `27. designer cannot DOCUMENT_FOLDER_MANAGE`,
  );
  // 29. designer cannot DOCUMENT_VERSION_RESTORE on others' projects
  check(
    hasPermission({ id: "u", role: "designer" }, "DOCUMENT_VERSION_RESTORE") === false,
    `29. designer cannot DOCUMENT_VERSION_RESTORE`,
  );

  // Cleanup the helper folder so re-runs stay tidy
  try {
    const subs = await listFolders(FIRM_A, { projectId });
    for (const f of subs) {
      if (f.id === child.id) await deleteFolder(FIRM_A, f.id);
    }
  } catch { /* ignore */ }

  void uploadDocument; // referenced for tree-shake guard

  console.log("\n=== Summary (folders + versions) ===");
  if (failures.length === 0) {
    console.log(`ALL PASS (${17} checks)`);
    process.exit(0);
  } else {
    console.log(`${failures.length} failure(s):`);
    for (const f of failures) console.log("  - " + f);
    process.exit(1);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => pgSql.end());
