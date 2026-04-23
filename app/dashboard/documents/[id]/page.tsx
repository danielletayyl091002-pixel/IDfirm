import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { getDocument, recordDocumentView } from "@/lib/db/queries/documents";
import { EntityPanels } from "@/components/linked-entities/entity-panels";
import { DocDetailClient } from "./client";

export default async function DocDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const doc = await getDocument(s.firmId, id);
  if (!doc) notFound();

  // Emit document.viewed event on load (async, fire-and-forget-ish).
  await recordDocumentView(s.firmId, id, s.userId, null).catch(() => {});

  return (
    <div className="space-y-4">
      <Link href="/dashboard/documents" className="text-xs text-muted-foreground hover:underline">← Documents</Link>
      <div>
        <h1 className="text-2xl font-semibold">{doc.originalFilename ?? "Document"}</h1>
        <p className="text-sm text-muted-foreground">{doc.mimeType} · {((doc.sizeBytes ?? 0) / 1024).toFixed(1)} KB · {doc.sourceChannel}</p>
      </div>
      <DocDetailClient
        id={doc.id}
        storagePath={doc.storagePath}
        mimeType={doc.mimeType}
        classifierResult={doc.classifierResult as Record<string, unknown>}
        extractedData={doc.extractedData as Record<string, unknown>}
        extractedDataSource={doc.extractedDataSource}
        routingStatus={doc.routingStatus}
        associatedProjectId={doc.associatedProjectId}
        associatedVendorId={doc.associatedVendorId}
        associatedClientId={doc.associatedClientId}
        associatedQuoteId={doc.associatedQuoteId}
        associatedSupplierInvoiceId={doc.associatedSupplierInvoiceId}
        deleted={!!doc.deletedAt}
      />
      <EntityPanels firmId={s.firmId} entityType="document" entityId={doc.id} currentUserId={s.userId} className="mt-6" />
    </div>
  );
}
