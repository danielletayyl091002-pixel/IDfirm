import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDevSession } from "@/lib/auth/dev-login";
import { getGrnWithLines } from "@/lib/db/queries/purchase-orders";
import { withFirm } from "@/lib/db/client";
import { firms as firmsT, poLineItems, users as usersT } from "@/lib/db/schema";
import { renderGrnBuffer } from "@/lib/pdf/grn";

export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { id } = await params;
  const pid = z.string().uuid().safeParse(id);
  if (!pid.success) return NextResponse.json({ error: "invalid_id" }, { status: 400 });

  const data = await getGrnWithLines(s.firmId, pid.data);
  if (!data || !data.po) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { firm, poLineDescs, receivedByName } = await withFirm(s.firmId, async (tx) => {
    const [firm] = await tx.select().from(firmsT).where(eq(firmsT.id, s.firmId));
    const lines = await tx.select().from(poLineItems).where(eq(poLineItems.poId, data.po!.id));
    const map: Record<string, string> = {};
    for (const l of lines) map[l.id] = l.description;
    let receivedByName: string | null = null;
    if (data.grn.receivedByUserId) {
      const [u] = await tx.select().from(usersT).where(eq(usersT.id, data.grn.receivedByUserId));
      receivedByName = u?.name ?? null;
    }
    return { firm: firm!, poLineDescs: map, receivedByName };
  });

  const buf = await renderGrnBuffer({
    firm: { name: firm.name, uen: firm.uen },
    poNumber: data.po.poNumber ?? data.po.id.slice(0, 8),
    receivedAt: data.grn.receivedAt,
    receivedByName,
    conditionNotes: data.grn.conditionNotes,
    lines: data.lines.map((l) => ({ description: poLineDescs[l.poLineId] ?? "(unknown line)", qtyReceived: l.qtyReceived, condition: l.condition })),
  });
  return new NextResponse(new Uint8Array(buf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="grn-${data.grn.id.slice(0,8)}.pdf"` },
  });
}
