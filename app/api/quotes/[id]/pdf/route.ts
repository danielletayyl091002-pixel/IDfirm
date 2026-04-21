import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDevSession } from "@/lib/auth/dev-login";
import { getQuoteWithLines } from "@/lib/db/queries/quotes";
import { withFirm } from "@/lib/db/client";
import { firms, projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { renderQuoteBuffer } from "@/lib/pdf/quote";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getDevSession();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { id } = await params;
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return NextResponse.json({ error: "invalid_id" }, { status: 400 });

  const result = await getQuoteWithLines(session.firmId, parsed.data);
  if (!result) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { quote, lines } = result;
  const { firmRow, projectRow } = await withFirm(session.firmId, async (tx) => {
    const [firmRow] = await tx.select().from(firms).where(eq(firms.id, session.firmId));
    const [projectRow] = await tx.select().from(projects).where(eq(projects.id, quote.projectId));
    return { firmRow, projectRow };
  });
  if (!firmRow || !projectRow) return NextResponse.json({ error: "linked_row_missing" }, { status: 404 });

  const buf = await renderQuoteBuffer({
    firm: { name: firmRow.name, uen: firmRow.uen ?? null },
    project: { name: projectRow.name },
    quote: {
      id: quote.id,
      status: quote.status,
      version: quote.version,
      subtotalCents: quote.subtotalCents,
      gstCents: quote.gstCents,
      totalCents: quote.totalCents,
      marginPctBps: quote.marginPctBps,
      createdAt: quote.createdAt,
    },
    lines: lines.map((l) => ({
      position: l.position,
      category: l.category,
      description: l.description,
      qty: l.qty,
      unit: l.unit,
      unitPriceCents: l.unitPriceCents,
      totalCents: l.totalCents,
    })),
  });

  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="quote-${quote.id.slice(0, 8)}.pdf"`,
    },
  });
}
