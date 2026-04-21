import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { withFirm } from "@/lib/db/client";
import { purchaseOrders, poLineItems } from "@/lib/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { NewGrnForm } from "./form";

export default async function NewGrnPage({ searchParams }: { searchParams: Promise<{ poId?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;

  const availablePos = await withFirm(s.firmId, (tx) =>
    tx.select().from(purchaseOrders).where(inArray(purchaseOrders.status, ["sent", "acknowledged", "partial"])),
  );
  const activePoId = sp.poId && availablePos.some((p) => p.id === sp.poId) ? sp.poId : availablePos[0]?.id ?? null;
  const poLines = activePoId
    ? await withFirm(s.firmId, (tx) => tx.select().from(poLineItems).where(eq(poLineItems.poId, activePoId)))
    : [];

  return (
    <NewGrnForm
      pos={availablePos.map((p) => ({ id: p.id, poNumber: p.poNumber ?? p.id.slice(0, 8), status: p.status }))}
      initialPoId={activePoId}
      initialLines={poLines.map((l) => ({ id: l.id, description: l.description, qty: l.qty, unit: l.unit }))}
    />
  );
}
