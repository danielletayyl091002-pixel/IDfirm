import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listVendors } from "@/lib/db/queries/vendors";
import { listAcceptedQuotes } from "@/lib/db/queries/purchase-orders";
import { withFirm } from "@/lib/db/client";
import { quotes, quoteLineItems, projects } from "@/lib/db/schema";
import { eq, inArray } from "drizzle-orm";
import { NewPoForm } from "./form";

export default async function NewPoPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const [vendorsList, accepted] = await Promise.all([
    listVendors(s.firmId),
    listAcceptedQuotes(s.firmId),
  ]);
  const acceptedIds = accepted.map((q) => q.id);
  const projectIds = Array.from(new Set(accepted.map((q) => q.projectId)));
  const projs = projectIds.length > 0
    ? await withFirm(s.firmId, (tx) => tx.select().from(projects).where(inArray(projects.id, projectIds)))
    : [];
  const qLines = acceptedIds.length > 0
    ? await withFirm(s.firmId, (tx) => tx.select().from(quoteLineItems).where(inArray(quoteLineItems.quoteId, acceptedIds)))
    : [];
  const qRows = acceptedIds.length > 0
    ? await withFirm(s.firmId, (tx) => tx.select().from(quotes).where(inArray(quotes.id, acceptedIds)))
    : [];
  return (
    <NewPoForm
      vendors={vendorsList.map((v) => ({ id: v.id, name: v.name }))}
      projects={projs.map((p) => ({ id: p.id, name: p.name }))}
      acceptedQuotes={qRows.map((q) => ({
        id: q.id,
        projectId: q.projectId,
        projectName: projs.find((p) => p.id === q.projectId)?.name ?? "?",
        lines: qLines.filter((l) => l.quoteId === q.id).map((l) => ({
          position: l.position, description: l.description, qty: l.qty, unit: l.unit,
          unitPriceCents: l.unitPriceCents, totalCents: l.totalCents,
        })),
      }))}
    />
  );
}
