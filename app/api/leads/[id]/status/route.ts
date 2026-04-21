import { NextRequest, NextResponse } from "next/server";
import { getDevSession } from "@/lib/auth/dev-login";
import { LeadStatusUpdateSchema } from "@/lib/validation/lead";
import { updateLeadStatus } from "@/lib/db/queries/leads";
import { z } from "zod";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getDevSession();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const { id } = await params;
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) return NextResponse.json({ error: "invalid_id" }, { status: 400 });

  const body = await req.json().catch(() => null);
  const parsed = LeadStatusUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "validation", issues: parsed.error.issues }, { status: 422 });
  }

  const row = await updateLeadStatus(session.firmId, parsedId.data, parsed.data.status, parsed.data.reason);
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true, row });
}

export const POST = PATCH;
