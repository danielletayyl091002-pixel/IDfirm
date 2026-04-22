"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Loader2 } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { updateExtractedDataAction, routeDocumentAction, softDeleteDocumentAction } from "../actions";

type Props = {
  id: string;
  storagePath: string;
  mimeType: string | null;
  classifierResult: Record<string, unknown>;
  extractedData: Record<string, unknown>;
  extractedDataSource: string;
  routingStatus: string;
  associatedProjectId: string | null;
  associatedVendorId: string | null;
  associatedClientId: string | null;
  associatedQuoteId: string | null;
  associatedSupplierInvoiceId: string | null;
  deleted: boolean;
};

export function DocDetailClient(p: Props) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const previewUrl = `/api/documents/download?path=${encodeURIComponent(p.storagePath)}`;
  const isPdf = (p.mimeType ?? "").includes("pdf");
  const isImage = (p.mimeType ?? "").startsWith("image/");

  const [jsonText, setJsonText] = React.useState(() =>
    JSON.stringify({ classifierResult: p.classifierResult, extractedData: p.extractedData }, null, 2),
  );

  const initialAssoc: "none" | "project" | "vendor" | "client" | "quote" | "supplier_invoice" =
    p.associatedProjectId ? "project"
    : p.associatedVendorId ? "vendor"
    : p.associatedClientId ? "client"
    : p.associatedQuoteId ? "quote"
    : p.associatedSupplierInvoiceId ? "supplier_invoice"
    : "none";
  const [assocKind, setAssocKind] = React.useState(initialAssoc);
  const [assocId, setAssocId] = React.useState(
    p.associatedProjectId ?? p.associatedVendorId ?? p.associatedClientId ??
    p.associatedQuoteId ?? p.associatedSupplierInvoiceId ?? "",
  );

  function saveJson() {
    let parsed: Record<string, unknown>;
    try { parsed = JSON.parse(jsonText); }
    catch { toast.error("Invalid JSON"); return; }
    start(async () => {
      const res = await updateExtractedDataAction(p.id, {
        classifierResult: (parsed.classifierResult as Record<string, unknown>) ?? {},
        extractedData: (parsed.extractedData as Record<string, unknown>) ?? {},
      });
      if (res.ok) { toast.success("Saved"); router.refresh(); }
      else toast.error("Save failed");
    });
  }

  function saveRouting() {
    start(async () => {
      const routing = assocKind === "none"
        ? { kind: "clear" as const }
        : { kind: assocKind, id: assocId.trim() };
      const res = await routeDocumentAction(p.id, routing);
      if (res.ok) { toast.success("Routing saved"); router.refresh(); }
      else toast.error("Route failed");
    });
  }

  async function doDelete() {
    await softDeleteDocumentAction(p.id);
    toast.success("Deleted");
    router.push("/dashboard/documents");
  }

  return (
    <div className="grid grid-cols-2 gap-4">
      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Preview</h2>
        {isPdf && <iframe src={previewUrl} className="h-96 w-full rounded border" />}
        {isImage && <img src={previewUrl} alt="" className="max-h-96 w-full rounded border object-contain" />}
        {!isPdf && !isImage && <a href={previewUrl} className="underline text-sm">Download</a>}
      </section>

      <section className="space-y-4">
        <div className="rounded-lg border bg-card p-4">
          <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">Extracted data ({p.extractedDataSource})</h2>
          <textarea value={jsonText} onChange={(e) => setJsonText(e.target.value)} rows={10}
                    className="w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-xs" />
          <Button size="sm" onClick={saveJson} disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save JSON
          </Button>
        </div>

        <div className="rounded-lg border bg-card p-4 space-y-3">
          <h2 className="text-sm font-semibold uppercase text-muted-foreground">Routing ({p.routingStatus})</h2>
          <div>
            <Label>Associate with</Label>
            <Select value={assocKind} onValueChange={(v) => setAssocKind(v as typeof assocKind)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(["none", "project", "vendor", "client", "quote", "supplier_invoice"] as const).map((k) =>
                  <SelectItem key={k} value={k}>{k}</SelectItem>,
                )}
              </SelectContent>
            </Select>
          </div>
          {assocKind !== "none" && (
            <div><Label>{assocKind} id</Label><Input value={assocId} onChange={(e) => setAssocId(e.target.value)} /></div>
          )}
          <Button size="sm" onClick={saveRouting} disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save routing
          </Button>
        </div>

        <div className="rounded-lg border border-destructive/40 bg-card p-4">
          <ConfirmDialog
            trigger={
              <Button variant="destructive" disabled={p.deleted}>
                {p.deleted ? "Already deleted" : "Soft-delete document"}
              </Button>
            }
            title="Soft-delete this document?"
            description="The document will be hidden from the default list. This cannot be undone from the UI."
            confirmLabel="Delete"
            destructive
            disabled={p.deleted}
            onConfirm={doDelete}
          />
        </div>
      </section>
    </div>
  );
}
