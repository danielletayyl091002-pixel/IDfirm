import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listDocuments } from "@/lib/db/queries/documents";
import { FileText } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentRowActions } from "./row-actions";

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ showDeleted?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const rows = await listDocuments(s.firmId, { includeDeleted: sp.showDeleted === "1" });
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Documents</h1>
          <p className="text-sm text-muted-foreground">{s.firmName}</p>
        </div>
        <div className="flex gap-2">
          <Link href={sp.showDeleted === "1" ? "/dashboard/documents" : "/dashboard/documents?showDeleted=1"}
                className="rounded-md border px-3 py-2 text-sm hover:bg-accent">
            {sp.showDeleted === "1" ? "Hide deleted" : "Show deleted"}
          </Link>
          <Link href="/dashboard/documents/upload"><Button>Upload document</Button></Link>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-md border">
          <EmptyState
            icon={FileText}
            title={sp.showDeleted === "1" ? "No documents (including deleted) yet" : "No documents yet"}
            description="Upload contracts, invoices, floorplans, or supplier quotes. The classifier will route them to the right workflow."
            cta={<Link href="/dashboard/documents/upload"><Button>Upload document</Button></Link>}
          />
        </div>
      ) : (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Received</TableHead>
              <TableHead>Filename</TableHead>
              <TableHead>Channel</TableHead>
              <TableHead>Doc type</TableHead>
              <TableHead>Routing</TableHead>
              <TableHead>Association</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const docType = (r.classifierResult as Record<string, unknown>)?.doc_type ?? "—";
              const assoc = r.associatedProjectId ? "project"
                : r.associatedVendorId ? "vendor"
                : r.associatedClientId ? "client"
                : r.associatedQuoteId ? "quote"
                : r.associatedSupplierInvoiceId ? "supplier_invoice"
                : "—";
              return (
                <TableRow key={r.id} className={r.deletedAt ? "opacity-50" : undefined}>
                  <TableCell className="text-xs text-muted-foreground">{new Date(r.receivedAt).toLocaleString()}</TableCell>
                  <TableCell className="font-mono text-xs">{r.originalFilename ?? "—"}</TableCell>
                  <TableCell>{r.sourceChannel}</TableCell>
                  <TableCell>{String(docType)}</TableCell>
                  <TableCell>{r.routingStatus}{r.deletedAt ? " (deleted)" : ""}</TableCell>
                  <TableCell className="text-xs">{assoc}</TableCell>
                  <TableCell className="text-right"><DocumentRowActions id={r.id} deleted={Boolean(r.deletedAt)} /></TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      )}
    </div>
  );
}
