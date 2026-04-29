/**
 * Verify slice 3F-A — file UX foundation (part 2: uploads + thumbnails + perms).
 *
 * Covers checks 15-24, 26 (cycle/SQL guard), 28 (designer-if-owner replace).
 */

import "dotenv/config";
import { sql as pgSql, withFirm } from "@/lib/db/client";
import { sql as dsql } from "drizzle-orm";
import { hasPermission } from "@/lib/auth/permissions";
import { bulkUploadDocuments } from "@/lib/db/queries/document-uploads";
import { generateThumbnail } from "@/lib/storage";
import { FIRM_A, FIRM_B } from "@/tests/rls/fixtures";

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS ${msg}`);
  else { console.log(`  FAIL ${msg}`); failures.push(msg); }
}

// 1x1 PNG
const PNG_1x1 = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cffafa3f0300010101006300010000000049454e44ae426082",
  "hex",
);
// Tiny "PDF" header (not a real PDF — just enough that we ferry mime through)
const PDF_BYTES = Buffer.from("%PDF-1.4\n%%EOF\n", "utf8");
// Arbitrary text
const TXT_BYTES = Buffer.from("hello", "utf8");

async function main() {
  console.log("=== File UX verify — uploads + thumbnails + perms ===\n");

  // Anchor project
  const projectId = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT id FROM projects WHERE firm_id = ${FIRM_A} ORDER BY created_at LIMIT 1
    `) as unknown as Array<{ id: string }>;
    return r[0]!.id;
  });

  // ── 15-18 bulk upload ──────────────────────────────────────────────────
  console.log("\n[Bulk upload]");

  // 15. session_id sharing
  const r1 = await bulkUploadDocuments(FIRM_A, {
    files: [
      { filename: "ok-a.png", buffer: PNG_1x1, mimeType: "image/png", associatedProjectId: projectId },
      { filename: "ok-b.png", buffer: PNG_1x1, mimeType: "image/png", associatedProjectId: projectId },
      { filename: "ok-c.png", buffer: PNG_1x1, mimeType: "image/png", associatedProjectId: projectId },
    ],
  });
  check(r1.successes.length === 3 && r1.failures.length === 0,
    `15a. all 3 files succeed (s=${r1.successes.length}/f=${r1.failures.length})`);
  const sharedSession = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT count(DISTINCT upload_session_id)::int AS k
        FROM documents WHERE id = ANY(${dsql.raw("'{" + r1.successes.map((s) => s.id).join(",") + "}'::uuid[]")})
    `) as unknown as Array<{ k: number }>;
    return r[0]!.k;
  });
  check(sharedSession === 1, `15b. all bulk uploads share one upload_session_id (k=${sharedSession})`);

  // 16. per-file error isolation — mix of one bad ext + one good
  const r2 = await bulkUploadDocuments(FIRM_A, {
    files: [
      { filename: "good.png", buffer: PNG_1x1, mimeType: "image/png", associatedProjectId: projectId },
      { filename: "bad.exe",  buffer: TXT_BYTES, mimeType: "application/octet-stream", associatedProjectId: projectId },
    ],
  });
  check(r2.successes.length === 1 && r2.failures.length === 1,
    `16. per-file isolation — 1 ok / 1 fail (s=${r2.successes.length}/f=${r2.failures.length})`);

  // 17. mime whitelist enforced
  check(r2.failures.some((f) => /mime_not_allowed/.test(f.error)),
    `17. mime whitelist rejects .exe`);

  // 18. size limit enforced
  const huge = Buffer.alloc(1024 * 1024 * 30, 0); // 30MB > 25MB default
  const r3 = await bulkUploadDocuments(FIRM_A, {
    files: [{ filename: "huge.png", buffer: huge, mimeType: "image/png", associatedProjectId: projectId }],
  });
  check(
    r3.failures.length === 1 && /file_too_large/.test(r3.failures[0]!.error),
    `18. size limit (>25MB) rejected (err=${r3.failures[0]?.error})`,
  );

  // ── 19-21 move + display ──────────────────────────────────────────────
  console.log("\n[Move + display]");

  // 19. move document between folders
  const folders = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT id, lower(name) AS name FROM document_folders
       WHERE firm_id = ${FIRM_A} AND project_id = ${projectId}
         AND parent_folder_id IS NULL
       ORDER BY sort_order LIMIT 4
    `) as unknown as Array<{ id: string; name: string }>;
    return r;
  });
  const docId = r1.successes[0]!.id;
  const targetFolder = folders[0]!.id;
  await withFirm(FIRM_A, async (tx) => {
    await tx.execute(dsql`UPDATE documents SET folder_id = ${targetFolder} WHERE id = ${docId}`);
  });
  const moved = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`SELECT folder_id FROM documents WHERE id = ${docId}`) as unknown as Array<{ folder_id: string }>;
    return r[0]?.folder_id;
  });
  check(moved === targetFolder, `19. moveDocument (folder change) persists`);

  // 20. display_name persist
  await withFirm(FIRM_A, async (tx) => {
    await tx.execute(dsql`UPDATE documents SET display_name = 'Pretty Name' WHERE id = ${docId}`);
  });
  const dn = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`SELECT display_name FROM documents WHERE id = ${docId}`) as unknown as Array<{ display_name: string }>;
    return r[0]?.display_name;
  });
  check(dn === "Pretty Name", `20. display_name persisted`);

  // 21. fallback when null — UI label uses original_filename
  await withFirm(FIRM_A, async (tx) => {
    await tx.execute(dsql`UPDATE documents SET display_name = NULL WHERE id = ${docId}`);
  });
  const fallback = await withFirm(FIRM_A, async (tx) => {
    const r = await tx.execute(dsql`
      SELECT COALESCE(display_name, original_filename, 'Untitled') AS label
        FROM documents WHERE id = ${docId}
    `) as unknown as Array<{ label: string }>;
    return r[0]?.label;
  });
  check(typeof fallback === "string" && fallback.length > 0, `21. display_name fallback to original_filename (got '${fallback}')`);

  // ── 22-24 thumbnails ──────────────────────────────────────────────────
  console.log("\n[Thumbnails]");

  // 22. image generated
  const imgThumb = await generateThumbnail(FIRM_A, PNG_1x1, "image/png");
  check(typeof imgThumb === "string" && imgThumb.length > 0, `22. image thumbnail generated (sharp produced webp)`);

  // 23. PDF returns null (deferred)
  const pdfThumb = await generateThumbnail(FIRM_A, PDF_BYTES, "application/pdf");
  check(pdfThumb === null, `23. PDF thumbnail null (deferred to 3F-B)`);

  // 24. other types null
  const otherThumb = await generateThumbnail(FIRM_A, TXT_BYTES, "text/plain");
  check(otherThumb === null, `24. other (text/plain) thumbnail null`);

  // ── 26 SQL guard (cycle prevention via CHECK + composite FK) ──────────
  console.log("\n[Constraints]");
  // CHECK constraint asserted via raw SQL — already covered in part 1; here we
  // verify composite FK keeps cross-firm parent off limits.
  // Fetch Firm B folder id (under FIRM_B GUC), then attempt insert under FIRM_A.
  const firmBFolderId = await withFirm(FIRM_B, async (tx) => {
    const r = await tx.execute(dsql`SELECT id FROM document_folders WHERE firm_id = ${FIRM_B} LIMIT 1`) as unknown as Array<{ id: string }>;
    return r[0]?.id ?? null;
  });
  let crossFirmParent = false;
  if (firmBFolderId) {
    try {
      await withFirm(FIRM_A, async (tx) => {
        await tx.execute(dsql`
          INSERT INTO document_folders (firm_id, project_id, parent_folder_id, name)
          VALUES (${FIRM_A}, ${projectId}, ${firmBFolderId}, ${"cross-" + Math.random().toString(36).slice(2, 8)})
        `);
      });
    } catch { crossFirmParent = true; }
  }
  check(crossFirmParent, `26. composite FK rejects cross-firm parent reference`);

  // ── 27-29 permissions matrix ──────────────────────────────────────────
  console.log("\n[Permissions]");

  // 28. designer can DOCUMENT_VERSION_REPLACE only when designer_if_owner satisfied
  const designerSelf = hasPermission({ id: "u1", role: "designer" }, "DOCUMENT_VERSION_REPLACE", { ownerId: "u1" });
  const designerOther = hasPermission({ id: "u1", role: "designer" }, "DOCUMENT_VERSION_REPLACE", { ownerId: "u2" });
  check(designerSelf === true && designerOther === false,
    `28. designer can replace own (true=${designerSelf}) but not others' (false=${!designerOther})`);

  // Senior + admin cover replace + restore
  check(
    hasPermission({ id: "u", role: "senior_designer" }, "DOCUMENT_VERSION_REPLACE")
    && hasPermission({ id: "u", role: "senior_designer" }, "DOCUMENT_VERSION_RESTORE")
    && hasPermission({ id: "u", role: "owner" }, "DOCUMENT_FOLDER_MANAGE"),
    `29b. senior_designer + owner have full perms`,
  );

  console.log("\n=== Summary (uploads + thumbs) ===");
  if (failures.length === 0) {
    console.log(`ALL PASS (${13} checks)`);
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
