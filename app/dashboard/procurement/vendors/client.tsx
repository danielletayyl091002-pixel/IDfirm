"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { SortableHeader } from "@/components/ui/sortable-header";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { BulkActionsBar } from "@/components/ui/bulk-actions-bar";
import { toast } from "@/components/ui/sonner";
import { Loader2, Pencil, Plus, Trash2, Store } from "lucide-react";
import type { VendorRow } from "@/lib/validation/vendor";
import { createVendorAction, updateVendorAction, deleteVendorAction, bulkDeleteVendorsAction } from "./actions";

type FormV = {
  name: string; uen: string; gstRegistered: boolean;
  paymentTermsDays: number; contactEmail: string; bankAccount: string; xeroContactId: string;
};
const emptyForm = (): FormV => ({ name: "", uen: "", gstRegistered: false, paymentTermsDays: 30, contactEmail: "", bankAccount: "", xeroContactId: "" });
const formFromRow = (r: VendorRow): FormV => ({
  name: r.name, uen: r.uen ?? "", gstRegistered: r.gstRegistered,
  paymentTermsDays: r.paymentTermsDays, contactEmail: r.contactEmail ?? "",
  bankAccount: r.bankAccount ?? "", xeroContactId: r.xeroContactId ?? "",
});

export function VendorsClient({
  initialRows,
  nextCursor,
  hasPrev,
  initialSearch,
}: {
  initialRows: VendorRow[];
  nextCursor: string | null;
  hasPrev: boolean;
  initialSearch: string;
}) {
  const router = useRouter();
  const [rows, setRows] = React.useState(initialRows);
  React.useEffect(() => { setRows(initialRows); setSelected(new Set()); }, [initialRows]);
  const [pending, start] = React.useTransition();
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<VendorRow | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  function toggleRow(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }
  function toggleAll() {
    setSelected((s) => s.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));
  }
  const allChecked = rows.length > 0 && selected.size === rows.length;
  const someChecked = selected.size > 0 && selected.size < rows.length;

  async function handleDelete(id: string) {
    const res = await deleteVendorAction(id);
    if (res.ok) { toast.success("Vendor deleted"); setRows((r) => r.filter((x) => x.id !== id)); router.refresh(); }
    else toast.error("Delete failed");
  }

  async function handleBulkDelete() {
    const ids = Array.from(selected);
    const res = await bulkDeleteVendorsAction(ids);
    if (!res.ok) {
      toast.error("Bulk delete failed", { description: res.details ?? res.error });
      return;
    }
    if (res.affected > 0) setRows((r) => r.filter((x) => !selected.has(x.id)));
    setSelected(new Set());
    if (res.affected < ids.length) {
      toast.warning(`Deleted ${res.affected} of ${ids.length}`, { description: "Some rows may be referenced by POs or invoices (blocked by FK)." });
    } else {
      toast.success(`Deleted ${res.affected} vendor${res.affected === 1 ? "" : "s"}`);
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Vendors</h1>
          <p className="text-sm text-muted-foreground">Suppliers for POs and supplier invoices.</p>
        </div>
        <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Add vendor</Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search vendor name or UEN…" className="w-80" />
        {initialSearch && <span className="text-xs text-muted-foreground">filtering by: <code className="font-mono">{initialSearch}</code></span>}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border bg-card shadow-sm">
          <EmptyState
            icon={Store}
            title={initialSearch ? "No vendors match that search" : "No vendors yet"}
            description={initialSearch ? "Try a different keyword, or clear the search." : "Add your first vendor to start creating POs and supplier invoices."}
            cta={!initialSearch && <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Add vendor</Button>}
          />
        </div>
      ) : (
        <div className="rounded-2xl border bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allChecked ? true : someChecked ? "indeterminate" : false}
                    onCheckedChange={toggleAll}
                    aria-label="Select all vendors on this page"
                  />
                </TableHead>
                <TableHead><SortableHeader field="name" label="Name" /></TableHead>
                <TableHead>UEN</TableHead>
                <TableHead>GST</TableHead>
                <TableHead>Payment terms</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead><SortableHeader field="created_at" label="Created" /></TableHead>
                <TableHead className="w-24 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className={pending ? "opacity-60" : undefined} data-state={selected.has(r.id) ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox
                      checked={selected.has(r.id)}
                      onCheckedChange={() => toggleRow(r.id)}
                      aria-label={`Select ${r.name}`}
                    />
                  </TableCell>
                  <TableCell className="font-medium">
                    <a href={`/dashboard/procurement/vendors/${r.id}`} className="text-primary underline-offset-2 hover:underline">{r.name}</a>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.uen ?? "—"}</TableCell>
                  <TableCell>{r.gstRegistered ? "✓" : "—"}</TableCell>
                  <TableCell>{r.paymentTermsDays}d</TableCell>
                  <TableCell className="text-xs">{r.contactEmail ?? "—"}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleDateString()}</TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" aria-label="Edit vendor" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></Button>
                    <ConfirmDialog
                      trigger={<Button size="icon" variant="ghost" aria-label="Delete vendor"><Trash2 className="h-4 w-4" /></Button>}
                      title={`Delete ${r.name}?`}
                      description="This cannot be undone. Existing POs and invoices referencing this vendor will keep their stored copy of the vendor name."
                      confirmLabel="Delete"
                      destructive
                      onConfirm={() => handleDelete(r.id)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {rows.length > 0 && (
        <PaginationBar
          rowsOnPage={rows.length}
          nextCursor={nextCursor}
          hasPrev={hasPrev}
        />
      )}

      <BulkActionsBar
        selectedCount={selected.size}
        entityLabelSingular="vendor"
        entityLabelPlural="vendors"
        onClear={() => setSelected(new Set())}
        onConfirmDelete={handleBulkDelete}
      />

      {(creating || editing) && (
        <VendorDialog
          mode={creating ? "create" : "edit"}
          initial={editing ? formFromRow(editing) : emptyForm()}
          onClose={(saved) => {
            if (saved) {
              if (creating) setRows((r) => [saved, ...r]);
              else setRows((r) => r.map((x) => x.id === saved.id ? saved : x));
              router.refresh();
            }
            setCreating(false); setEditing(null);
          }}
          rowId={editing?.id ?? null}
        />
      )}
    </div>
  );
}

function VendorDialog(props: { mode: "create" | "edit"; initial: FormV; rowId: string | null; onClose: (saved?: VendorRow) => void }) {
  const [v, setV] = React.useState(props.initial);
  const [pending, start] = React.useTransition();
  // Track dirtiness: disable Save if nothing changed (edit mode only).
  const dirty = React.useMemo(() => {
    if (props.mode === "create") return true;
    return JSON.stringify(v) !== JSON.stringify(props.initial);
  }, [v, props.initial, props.mode]);

  function submit() {
    start(async () => {
      const input = {
        name: v.name, uen: v.uen || null, gstRegistered: v.gstRegistered,
        paymentTermsDays: v.paymentTermsDays, contactEmail: v.contactEmail || null,
        bankAccount: v.bankAccount || null, xeroContactId: v.xeroContactId || null,
      };
      const res = props.mode === "create"
        ? await createVendorAction(input)
        : await updateVendorAction(props.rowId!, input);
      if (res.ok) { toast.success(props.mode === "create" ? "Vendor created" : "Vendor updated"); props.onClose(res.row); }
      else toast.error("Save failed");
    });
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) props.onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.mode === "create" ? "Add vendor" : "Edit vendor"}</DialogTitle>
          <DialogDescription>Bank account stored plaintext in dev. Phase 3 adds envelope encryption.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); if (dirty && v.name.trim()) submit(); }} className="space-y-3">
          <div><Label>Name</Label><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoFocus /></div>
          <div><Label>UEN</Label><Input value={v.uen} onChange={(e) => setV({ ...v, uen: e.target.value })} /></div>
          <div className="flex items-center gap-3"><Switch checked={v.gstRegistered} onCheckedChange={(b) => setV({ ...v, gstRegistered: b })} /><Label>GST registered</Label></div>
          <div><Label>Payment terms (days)</Label><Input type="number" min={0} value={v.paymentTermsDays} onChange={(e) => setV({ ...v, paymentTermsDays: Number(e.target.value) })} /></div>
          <div><Label>Contact email</Label><Input type="email" value={v.contactEmail} onChange={(e) => setV({ ...v, contactEmail: e.target.value })} /></div>
          <div><Label>Bank account (dev plaintext)</Label><Input value={v.bankAccount} onChange={(e) => setV({ ...v, bankAccount: e.target.value })} /></div>
          <div><Label>Xero contact id</Label><Input value={v.xeroContactId} onChange={(e) => setV({ ...v, xeroContactId: e.target.value })} /></div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onClose()}>Cancel</Button>
            <Button type="submit" disabled={pending || !v.name.trim() || !dirty}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
