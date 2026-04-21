import { NextRequest, NextResponse } from "next/server";
import { getDevSession } from "@/lib/auth/dev-login";
import { getStorage } from "@/lib/storage";
import { recordDocumentView } from "@/lib/db/queries/documents";
import { db } from "@/lib/db/client";
import { documents } from "@/lib/db/schema";
import { and, eq, isNull } from "drizzle-orm";

export async function GET(req: NextRequest) {
  const s = await getDevSession();
  if (!s) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const storagePath = req.nextUrl.searchParams.get("path");
  if (!storagePath) return NextResponse.json({ error: "missing_path" }, { status: 400 });

  // Enforce firm ownership via DB lookup + storage_path match. Never trust
  // the path query param alone — the document row is the source of truth.
  const [doc] = await db.select().from(documents).where(and(
    eq(documents.firmId, s.firmId),
    eq(documents.storagePath, storagePath),
    isNull(documents.deletedAt),
  ));
  if (!doc) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const storage = getStorage();
  const buf = await storage.readFile(s.firmId, storagePath);
  if (!buf) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await recordDocumentView(s.firmId, doc.id, s.userId, req.headers.get("x-forwarded-for")?.split(",")[0] ?? null).catch(() => {});
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "content-type": doc.mimeType ?? "application/octet-stream",
      "content-disposition": `inline; filename="${(doc.originalFilename ?? "file").replace(/"/g, "")}"`,
    },
  });
}
