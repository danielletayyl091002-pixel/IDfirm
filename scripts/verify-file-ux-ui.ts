/**
 * Verify slice 3F-B — file UX UI surface.
 *
 * The UI is exercised through the same server actions and queries as 3F-A.
 * We assert behaviors of the underlying actions that the new components
 * depend on, plus the "recent uploads" Today view extension and a permission
 * matrix sanity check covering what the UI gates.
 */

import "dotenv/config";
import { sql as pgSql, withFirm } from "@/lib/db/client";
import { sql as dsql } from "drizzle-orm";
import { hasPermission } from "@/lib/auth/permissions";
import {
  createFolder, deleteFolder, moveFolder,
} from "@/lib/db/queries/document-folders";
import {
  replaceDocument, restoreVersion, listVersions,
} from "@/lib/db/queries/document-versions";
import {
  bulkUploadDocuments, moveDocument, documentDisplayLabel,
} from "@/lib/db/queries/document-uploads";
import { listRecentUploads } from "@/lib/db/queries/today-view-queries";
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
const TXT = Buffer.from("hello", "utf8");

async function pickProject(firmId: string): Promise<string> {
  return withFirm(firmId, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT id FROM projects WHERE firm_id = ${firmId} ORDER BY created_at LIMIT 1
    `) as unknown as Array<{ id: string }>;
    return r[0]!.id;
  });
}

async function main() {
  console.log("=== File UX UI verify (slice 3F-B) ===\n");

  const projectId = await pickProject(FIRM_A);

  // 1. bulkUpload returns per-file ok/error map
  const bulk = await bulkUploadDocuments(FIRM_A, {
    files: [
      { filename: "ui-good.png", buffer: PNG_1x1, mimeType: "image/png", associatedProjectId: projectId },
      { filename: "ui-bad.exe", buffer: TXT, mimeType: "application/octet-stream", associatedProjectId: projectId },
    ],
  });
  check(
    bulk.successes.length === 1 && bulk.failures.length === 1,
    `1. bulkUpload returns per-file ok/error map (s=${bulk.successes.length}/f=${bulk.failures.length})`,
  );

  const seedDocId = bulk.successes[0]!.id;

  // 2. moveDocument updates folder_id atomically
  const targetFolder = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT id FROM document_folders WHERE firm_id = ${FIRM_A} AND project_id = ${projectId}
       AND parent_folder_id IS NULL LIMIT 1
    `) as unknown as Array<{ id: string }>;
    return r[0]!.id;
  });
  await moveDocument(FIRM_A, { documentId: seedDocId, folderId: targetFolder });
  const movedFolder = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`SELECT folder_id FROM documents WHERE id = ${seedDocId}`) as unknown as Array<{ folder_id: string }>;
    return r[0]?.folder_id;
  });
  check(movedFolder === targetFolder, `2. moveDocument updates folder_id (got ${movedFolder?.slice(0, 8)})`);

  // 3 + 4. restoreVersion + replaceDocument lifecycle
  const r1 = await replaceDocument(FIRM_A, {
    documentId: seedDocId, buffer: PNG_1x1, filename: "ui-v2.png", mimeType: "image/png",
    replacementReason: "ui-test",
  });
  check(r1.versionNumber === 2, `4. replaceDocument creates new version (n=${r1.versionNumber})`);

  const versions = await listVersions(FIRM_A, seedDocId);
  const v1 = versions.find((v) => v.versionNumber === 1)!;
  await restoreVersion(FIRM_A, { documentId: seedDocId, versionId: v1.id });
  const after = await listVersions(FIRM_A, seedDocId);
  const currentRowCount = after.filter((v) => v.isCurrent).length;
  const docCurrentVersion = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`SELECT current_version_id FROM documents WHERE id = ${seedDocId}`) as unknown as Array<{ current_version_id: string }>;
    return r[0]?.current_version_id;
  });
  check(
    currentRowCount === 1 && docCurrentVersion === v1.id,
    `3. restoreVersion: prior current flips off, restored becomes current, documents.current_version_id updates`,
  );

  // 5. createFolder rejects parent=descendant cycle
  const a = await createFolder(FIRM_A, {
    name: `ui-cycle-a-${Date.now() + "-" + Math.random().toString(36).slice(2, 6)}`,
    projectId,
  });
  const b = await createFolder(FIRM_A, {
    name: `ui-cycle-b-${Date.now() + "-" + Math.random().toString(36).slice(2, 6)}`,
    projectId, parentFolderId: a.id,
  });
  let cycleBlocked = false;
  try { await moveFolder(FIRM_A, a.id, b.id); }
  catch (e) { cycleBlocked = (e as Error).message.startsWith("cycle_"); }
  check(cycleBlocked, `5. createFolder/moveFolder rejects parent=descendant cycle`);

  // 6. deleteFolder rejects when system_default=true
  const sysFolderId = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT id FROM document_folders WHERE firm_id = ${FIRM_A} AND project_id = ${projectId}
       AND system_default = true LIMIT 1
    `) as unknown as Array<{ id: string }>;
    return r[0]!.id;
  });
  let sysBlocked = false;
  try { await deleteFolder(FIRM_A, sysFolderId); }
  catch (e) { sysBlocked = /system_default/.test((e as Error).message); }
  check(sysBlocked, `6. deleteFolder rejects when system_default=true`);

  // 7. RLS: Firm B sees no Firm A folders or versions
  const folderLeak = await withFirm(FIRM_B, async (tx) => {
    const r = await tx.execute(dsql`SELECT count(*)::int AS n FROM document_folders WHERE firm_id = ${FIRM_A}`) as unknown as Array<{ n: number }>;
    return r[0]!.n;
  });
  const versionLeak = await withFirm(FIRM_B, async (tx) => {
    const r = await tx.execute(dsql`SELECT count(*)::int AS n FROM document_versions WHERE firm_id = ${FIRM_A}`) as unknown as Array<{ n: number }>;
    return r[0]!.n;
  });
  check(folderLeak === 0 && versionLeak === 0, `7. RLS: Firm B sees 0 Firm A folders + versions`);

  // 8. Permission: designer cannot DOCUMENT_FOLDER_MANAGE
  check(
    hasPermission({ id: "u", role: "designer" }, "DOCUMENT_FOLDER_MANAGE") === false,
    `8. designer cannot DOCUMENT_FOLDER_MANAGE`,
  );

  // 9. designer can replaceDocument on own project
  check(
    hasPermission({ id: "u1", role: "designer" }, "DOCUMENT_VERSION_REPLACE", { ownerId: "u1" }) === true,
    `9. designer can DOCUMENT_VERSION_REPLACE on own (designer_if_owner)`,
  );

  // 10. designer cannot restoreVersion on others' projects
  check(
    hasPermission({ id: "u1", role: "designer" }, "DOCUMENT_VERSION_RESTORE", { ownerId: "u2" }) === false,
    `10. designer cannot DOCUMENT_VERSION_RESTORE`,
  );

  // 11. Today view recentUploads scoped to viewer
  const ownerRecent = await withFirm(FIRM_A, async (tx) =>
    listRecentUploads(tx as never, "owner", []),
  );
  check(ownerRecent.count >= 1, `11a. owner sees firm-wide recent uploads (count=${ownerRecent.count})`);

  const designerEmpty = await withFirm(FIRM_A, async (tx) =>
    listRecentUploads(tx as never, "designer", []),
  );
  check(designerEmpty.count === 0, `11b. designer with no visible projects sees 0 (count=${designerEmpty.count})`);

  const designerScoped = await withFirm(FIRM_A, async (tx) =>
    listRecentUploads(tx as never, "designer", [projectId]),
  );
  check(
    designerScoped.count >= 1 && designerScoped.items.length <= 3,
    `11c. designer sees only their projects' uploads (count=${designerScoped.count}, items=${designerScoped.items.length})`,
  );

  // 12. Display name fallback
  await withFirm(FIRM_A, async (tx) => {
    await tx.execute(dsql`UPDATE documents SET display_name = NULL, original_filename = 'fallback.png' WHERE id = ${seedDocId}`);
  });
  const fallback = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`SELECT display_name, original_filename FROM documents WHERE id = ${seedDocId}`) as unknown as Array<{ display_name: string | null; original_filename: string | null }>;
    return r[0]!;
  });
  const label = documentDisplayLabel({ displayName: fallback.display_name, originalFilename: fallback.original_filename });
  check(label === "fallback.png", `12. display_name null falls back to original_filename (got '${label}')`);

  console.log("\n=== Summary (file UX UI surface) ===");
  if (failures.length === 0) {
    console.log(`ALL PASS (14 checks across 12 behaviors)`);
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
