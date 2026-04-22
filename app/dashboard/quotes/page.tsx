import Link from "next/link";
import { redirect } from "next/navigation";
import { FileSignature } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { listQuotes, type QuoteSort } from "@/lib/db/queries/quotes";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { SortableHeader } from "@/components/ui/sortable-header";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { centsToSgd } from "@/lib/utils";
import { GenerateQuoteButton } from "./generate-quote-button";

const ALLOWED_SORTS: readonly QuoteSort[] = [
  "created_at:desc", "created_at:asc",
  "total:desc", "total:asc",
  "status:asc", "status:desc",
];

function coerceSort(raw: string | undefined): QuoteSort {
  return (raw && (ALLOWED_SORTS as readonly string[]).includes(raw)) ? (raw as QuoteSort) : "created_at:desc";
}

export default async function QuotesPage({
  searchParams,
}: { searchParams: Promise<{ q?: string; sort?: string; cursor?: string }> }) {
  const session = await getDevSession();
  if (!session) redirect("/login");
  const sp = await searchParams;
  const { rows, nextCursor } = await listQuotes({
    firmId: session.firmId,
    search: sp.q?.trim() || undefined,
    sort: coerceSort(sp.sort),
    cursor: sp.cursor ?? null,
  });
  const hasPrev = Boolean(sp.cursor);
  const searched = Boolean(sp.q?.trim());

  return (
    <>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Quotes</h1>
          <p className="text-sm text-muted-foreground">{session.firmName}</p>
        </div>
        <GenerateQuoteButton />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search project name…" className="w-80" />
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border">
          <EmptyState
            icon={FileSignature}
            title={searched ? "No quotes match that search" : "No quotes yet"}
            description={searched
              ? "Try a different project name, or clear the search."
              : "Generate a quote from a qualified lead. The drafting flow runs in manual or agent mode depending on your settings."}
            cta={!searched && <GenerateQuoteButton />}
          />
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead><SortableHeader field="created_at" label="Created" /></TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Version</TableHead>
                <TableHead><SortableHeader field="status" label="Status" /></TableHead>
                <TableHead className="text-right">Subtotal</TableHead>
                <TableHead className="text-right">GST</TableHead>
                <TableHead className="text-right"><SortableHeader field="total" label="Total" align="right" /></TableHead>
                <TableHead className="text-right">Margin %</TableHead>
                <TableHead>Source</TableHead>
                <TableHead className="w-24 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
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
                    <Link href={`/dashboard/quotes/${r.id}` as never} className="underline">Open</Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {rows.length > 0 && (
        <div className="mt-4">
          <PaginationBar rowsOnPage={rows.length} nextCursor={nextCursor} hasPrev={hasPrev} />
        </div>
      )}
    </>
  );
}
