import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { withFirm } from "@/lib/db/client";
import { quotes } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { listVariationsForQuote } from "@/lib/db/queries/variations";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { CreateVariationButton } from "./create-button";

export default async function VariationsPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const [parent] = await withFirm(s.firmId, (tx) => tx.select().from(quotes).where(eq(quotes.id, id)));
  if (!parent) notFound();
  // If this IS a variation, redirect to the parent's variations list.
  if (parent.kind === "variation" && parent.parentQuoteId) redirect(`/dashboard/quotes/${parent.parentQuoteId}/variations`);
  const vs = await listVariationsForQuote(s.firmId, id);
  return (
    <div className="space-y-4">
      <Link href={`/dashboard/quotes/${id}`} className="text-xs text-muted-foreground hover:underline">← Back to quote</Link>
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Variations for quote v{parent.version}</h1>
          <p className="text-sm text-muted-foreground">{parent.status} · contract value incl. variations tracked on contract detail</p>
        </div>
        <CreateVariationButton parentQuoteId={id} />
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>Variation</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Accepted</TableHead></TableRow></TableHeader>
          <TableBody>
            {vs.length === 0 && <TableRow><TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">No variations yet.</TableCell></TableRow>}
            {vs.map((v) => (
              <TableRow key={v.id}>
                <TableCell><Link href={`/dashboard/quotes/${v.id}`} className="underline font-mono text-xs">{v.id.slice(0, 8)}</Link></TableCell>
                <TableCell>{v.status}</TableCell>
                <TableCell className="text-right font-mono">{centsToSgd(v.totalCents)}</TableCell>
                <TableCell className="text-xs">{v.acceptedAt ? new Date(v.acceptedAt).toLocaleString() : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
