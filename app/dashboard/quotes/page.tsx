import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listQuotes } from "@/lib/db/queries/quotes";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { GenerateQuoteButton } from "./generate-quote-button";

export default async function QuotesPage() {
  const session = await getDevSession();
  if (!session) redirect("/login");
  const rows = await listQuotes(session.firmId);
  return (
    <>
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Quotes</h1>
          <p className="text-sm text-muted-foreground">{session.firmName}</p>
        </div>
        <GenerateQuoteButton />
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Created</TableHead>
              <TableHead>Project</TableHead>
              <TableHead>Version</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Subtotal</TableHead>
              <TableHead className="text-right">GST</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Margin %</TableHead>
              <TableHead>Source</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
                  No quotes yet. Click <span className="font-medium">Generate quote</span>.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</TableCell>
                <TableCell>{r.projectName}</TableCell>
                <TableCell>{r.version}</TableCell>
                <TableCell>{r.status}</TableCell>
                <TableCell className="text-right">{centsToSgd(r.subtotalCents)}</TableCell>
                <TableCell className="text-right">{centsToSgd(r.gstCents)}</TableCell>
                <TableCell className="text-right font-medium">{centsToSgd(r.totalCents)}</TableCell>
                <TableCell className="text-right">{(r.marginPctBps / 100).toFixed(2)}</TableCell>
                <TableCell className="text-xs">{r.generatedByAgent ? "agent" : "manual"}</TableCell>
                <TableCell className="text-right text-sm">
                  <Link href={`/dashboard/quotes/${r.id}`} className="underline">Open</Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
