import { notFound } from "next/navigation";
import { getQuoteByToken } from "@/lib/db/queries/portal";
import { centsToSgd } from "@/lib/utils";
import { PortalActions } from "./portal-actions";

export default async function PortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await getQuoteByToken(token);
  if (!view.ok) {
    if (view.code === "expired") {
      return <main className="mx-auto max-w-xl p-8"><h1 className="text-2xl font-semibold">Link expired</h1><p className="mt-2 text-sm text-muted-foreground">Contact your designer for a fresh link.</p></main>;
    }
    if (view.code === "not_viewable") {
      return <main className="mx-auto max-w-xl p-8"><h1 className="text-2xl font-semibold">Quote unavailable</h1></main>;
    }
    notFound();
  }
  const { firm, project, client, quote, lines } = view;
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-8">
      <header className="space-y-1 border-b pb-4">
        <div className="text-xs uppercase tracking-wide text-muted-foreground">Quotation</div>
        <h1 className="text-2xl font-semibold">{firm.name}</h1>
        <p className="text-sm text-muted-foreground">For: {client.name} — {project.name}</p>
        {quote.status === "accepted" && quote.acceptedAt && (
          <div className="mt-2 inline-block rounded-md bg-green-100 px-2 py-1 text-xs font-medium text-green-900">
            Accepted on {quote.acceptedAt.toDateString()}
          </div>
        )}
      </header>
      <section>
        <div className="overflow-hidden rounded-md border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/30">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">Description</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Unit price</th>
                <th className="px-3 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.position} className="border-b last:border-0">
                  <td className="px-3 py-2">{l.position}</td>
                  <td className="px-3 py-2">{l.description}</td>
                  <td className="px-3 py-2 text-right">{l.qty} {l.unit}</td>
                  <td className="px-3 py-2 text-right font-mono">{centsToSgd(l.unitPriceCents)}</td>
                  <td className="px-3 py-2 text-right font-mono">{centsToSgd(l.totalCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="flex justify-end">
        <div className="w-80 space-y-1 text-right text-sm">
          <div className="flex justify-between"><span>Subtotal:</span><span className="font-mono">SGD {centsToSgd(quote.subtotalCents)}</span></div>
          <div className="flex justify-between"><span>GST 9%:</span><span className="font-mono">SGD {centsToSgd(quote.gstCents)}</span></div>
          <div className="flex justify-between border-t pt-1 font-semibold"><span>Total:</span><span className="font-mono">SGD {centsToSgd(quote.totalCents)}</span></div>
        </div>
      </section>
      <PortalActions token={token} status={quote.status} firmName={firm.name} />
    </main>
  );
}
