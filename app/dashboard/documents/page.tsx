import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listDocuments } from "@/lib/db/queries/documents";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentsTableClient } from "./table-client";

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
        <DocumentsTableClient rows={rows} />
      )}
    </div>
  );
}
