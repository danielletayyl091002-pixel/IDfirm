"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { BulkActionsBar } from "@/components/ui/bulk-actions-bar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { Loader2 } from "lucide-react";
import { DocumentRowActions } from "./row-actions";
import { bulkSoftDeleteDocumentsAction, bulkRouteDocumentsAction } from "./actions";

type Row = {
  id: string;
  receivedAt: Date | string;
  originalFilename: string | null;
  sourceChannel: string;
  classifierResult: unknown;
  routingStatus: string;
  associatedProjectId: string | null;
  associatedVendorId: string | null;
  associatedClientId: string | null;
  associatedQuoteId: string | null;
  associatedSupplierInvoiceId: string | null;
  deletedAt: Date | string | null;
};

export function DocumentsTableClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  React.useEffect(() => setSelected(new Set()), [rows]);
  const [routeOpen, setRouteOpen] = React.useState(false);
  const [projectId, setProjectId] = React.useState("");
  const [pending, setPending] = React.useState(false);

  function toggleRow(id: string) {
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function toggleAll() {
    setSelected((s) => s.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));
  }
  const allChecked = rows.length > 0 && selected.size === rows.length;
  const someChecked = selected.size > 0 && selected.size < rows.length;

  async function bulkDelete() {
    const res = await bulkSoftDeleteDocumentsAction(Array.from(selected));
    if (!res.ok) toast.error("Bulk delete failed", { description: res.details ?? res.error });
    else { toast.success(`Soft-deleted ${res.affected} document${res.affected === 1 ? "" : "s"}`); setSelected(new Set()); router.refresh(); }
  }

  async function bulkRoute() {
    if (!/^[0-9a-f-]{36}$/i.test(projectId.trim())) { toast.error("Project ID must be a UUID"); return; }
    setPending(true);
    try {
      const res = await bulkRouteDocumentsAction(Array.from(selected), projectId.trim());
      if (!res.ok) toast.error("Bulk route failed", { description: res.details ?? res.error });
      else {
        toast.success(`Routed ${res.affected} document${res.affected === 1 ? "" : "s"} to project`);
        setRouteOpen(false); setProjectId(""); setSelected(new Set()); router.refresh();
      }
    } finally { setPending(false); }
  }

  return (
    <>
      <div className="rounded-2xl border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allChecked ? true : someChecked ? "indeterminate" : false}
                  onCheckedChange={toggleAll}
                  aria-label="Select all documents on this page"
                />
              </TableHead>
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
                <TableRow key={r.id} className={r.deletedAt ? "opacity-50" : undefined} data-state={selected.has(r.id) ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleRow(r.id)} aria-label={`Select ${r.originalFilename ?? r.id.slice(0, 8)}`} />
                  </TableCell>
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

      <BulkActionsBar
        selectedCount={selected.size}
        entityLabelSingular="document"
        entityLabelPlural="documents"
        onClear={() => setSelected(new Set())}
        onConfirmDelete={bulkDelete}
        deleteDescription="Soft-deletes the selected documents — they stay hidden unless Show deleted is toggled. Undo by contacting an admin."
        additionalActions={
          <Button size="sm" variant="outline" onClick={() => setRouteOpen(true)}>Route to project…</Button>
        }
      />

      <Dialog open={routeOpen} onOpenChange={(o) => { if (!pending) setRouteOpen(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Route {selected.size} document{selected.size === 1 ? "" : "s"} to a project</DialogTitle>
            <DialogDescription>Paste the target project UUID. Dropdown-picker UI is Phase 3 — this dialog takes raw IDs for now.</DialogDescription>
          </DialogHeader>
          <div>
            <Label>Project UUID</Label>
            <Input value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRouteOpen(false)} disabled={pending}>Cancel</Button>
            <Button onClick={bulkRoute} disabled={pending || !projectId.trim()}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Route {selected.size}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
