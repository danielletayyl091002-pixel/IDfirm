import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { getQuoteWithLines } from "@/lib/db/queries/quotes";
import { QuoteEditor } from "./editor";

export default async function QuoteDetail({ params }: { params: Promise<{ id: string }> }) {
  const session = await getDevSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const result = await getQuoteWithLines(session.firmId, id);
  if (!result) notFound();
  const { quote, lines } = result;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <Link href="/dashboard/quotes" className="text-xs text-muted-foreground hover:underline">← All quotes</Link>
          <h1 className="mt-1 text-2xl font-semibold">Quote v{quote.version}</h1>
          <p className="text-sm text-muted-foreground">
            Status: {quote.status} · {quote.generatedByAgent ? "agent-drafted" : "manual"} · id {quote.id.slice(0, 8)}
          </p>
        </div>
        <a
          href={`/api/quotes/${quote.id}/pdf`}
          className="rounded-md border px-3 py-2 text-sm hover:bg-accent"
        >
          Download PDF
        </a>
      </div>
      <QuoteEditor
        quoteId={quote.id}
        initialLines={lines.map((l) => ({
          position: l.position,
          category: l.category,
          description: l.description,
          qty: l.qty,
          unit: l.unit,
          unitPriceCents: l.unitPriceCents,
          totalCents: l.totalCents,
          sourceMaterialId: l.sourceMaterialId,
          reasoning: l.reasoning,
          confidenceScoreBps: l.confidenceScoreBps,
        }))}
        initialMarginPctBps={quote.marginPctBps}
        initialSubtotalCents={quote.subtotalCents}
        initialGstCents={quote.gstCents}
        initialTotalCents={quote.totalCents}
      />
    </div>
  );
}
