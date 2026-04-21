import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { getPurchaseOrderWithLines } from "@/lib/db/queries/purchase-orders";
import { withFirm } from "@/lib/db/client";
import { firms as firmsT } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { renderPoBuffer } from "@/lib/pdf/purchase-order";

export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { id } = await params;
  const pid = z.string().uuid().safeParse(id);
  if (!pid.success) return NextResponse.json({ error: "invalid_id" }, { status: 400 });

  const data = await getPurchaseOrderWithLines(s.firmId, pid.data);
  if (!data || !data.vendor) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const [firm] = await withFirm(s.firmId, (tx) => tx.select().from(firmsT).where(eq(firmsT.id, s.firmId)));
  const buf = await renderPoBuffer({
    firm: { name: firm!.name, uen: firm!.uen },
    vendor: { name: data.vendor.name, uen: data.vendor.uen, email: data.vendor.contactEmail, paymentTermsDays: data.vendor.paymentTermsDays },
    po: {
      poNumber: data.po.poNumber ?? data.po.id.slice(0, 8),
      status: data.po.status, totalCents: data.po.totalCents, gstCents: data.po.gstCents,
      issuedAt: data.po.issuedAt, expectedDeliveryAt: data.po.expectedDeliveryAt,
    },
    lines: data.lines.map((l) => ({ description: l.description, qty: l.qty, unit: l.unit, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents })),
  });
  return new NextResponse(new Uint8Array(buf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="po-${data.po.poNumber ?? data.po.id.slice(0,8)}.pdf"` },
  });
}
