import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listDocuments } from "@/lib/db/queries/documents";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { DocumentsTableClient } from "./table-client";

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ showDeleted?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const rows = await listDocuments(s.firmId, { includeDeleted: sp.showDeleted === "1" });
  return (
    <div>
      <PageHeader
        title="Documents"
        subtitle={s.firmName}
        actions={
          <>
            <Link href={sp.showDeleted === "1" ? "/dashboard/documents" : "/dashboard/documents?showDeleted=1"}>
              <Button variant="outline" size="sm">{sp.showDeleted === "1" ? "Hide deleted" : "Show deleted"}</Button>
            </Link>
            <Link href="/dashboard/documents/upload"><Button>Upload document</Button></Link>
          </>
        }
      />
      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={FileText}
            title={sp.showDeleted === "1" ? "No documents (including deleted) yet" : "No documents yet"}
            description="Upload contracts, invoices, floorplans, or supplier quotes. The classifier will route them to the right workflow."
            cta={<Link href="/dashboard/documents/upload"><Button>Upload document</Button></Link>}
          />
        </ContentCard>
      ) : (
        <DocumentsTableClient rows={rows} />
      )}
    </div>
  );
}
