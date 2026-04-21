import { NextRequest, NextResponse } from "next/server";
import { getDevSession } from "@/lib/auth/dev-login";
import { listAllMaterialsForExport } from "@/lib/db/queries/materials";
import { listAllLaborForExport } from "@/lib/db/queries/labor";
import { serializeMaterialsCsv } from "@/lib/csv/materials";
import { serializeLaborCsv } from "@/lib/csv/labor";

export async function GET(req: NextRequest) {
  const session = await getDevSession();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const kind = req.nextUrl.searchParams.get("kind");
  let csv: string;
  let filename: string;

  if (kind === "materials") {
    const rows = await listAllMaterialsForExport(session.firmId);
    csv = serializeMaterialsCsv(rows);
    filename = `materials-${session.firmName.replace(/\s+/g, "_")}.csv`;
  } else if (kind === "labor") {
    const rows = await listAllLaborForExport(session.firmId);
    csv = serializeLaborCsv(rows);
    filename = `labor-${session.firmName.replace(/\s+/g, "_")}.csv`;
  } else {
    return NextResponse.json({ error: "kind must be 'materials' or 'labor'" }, { status: 400 });
  }

  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}
