"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/sonner";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { VendorRow } from "@/lib/validation/vendor";
import { createVendorAction, updateVendorAction, deleteVendorAction } from "./actions";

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

export function VendorsClient({ initialRows }: { initialRows: VendorRow[] }) {
  const router = useRouter();
  const [rows, setRows] = React.useState(initialRows);
  const [pending, start] = React.useTransition();
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<VendorRow | null>(null);

  async function handleDelete(id: string) {
    const res = await deleteVendorAction(id);
    if (res.ok) { toast.success("Vendor deleted"); setRows((r) => r.filter((x) => x.id !== id)); router.refresh(); }
    else toast.error("Delete failed");
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Vendors</h1>
          <p className="text-sm text-muted-foreground">Suppliers for POs and supplier invoices.</p>
        </div>
        <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Add vendor</Button>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>UEN</TableHead>
              <TableHead>GST</TableHead>
              <TableHead>Payment terms</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">No vendors yet.</TableCell></TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id} className={pending ? "opacity-60" : undefined}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="font-mono text-xs">{r.uen ?? "—"}</TableCell>
                <TableCell>{r.gstRegistered ? "✓" : "—"}</TableCell>
                <TableCell>{r.paymentTermsDays}d</TableCell>
                <TableCell className="text-xs">{r.contactEmail ?? "—"}</TableCell>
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
        <div className="space-y-3">
          <div><Label>Name</Label><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
          <div><Label>UEN</Label><Input value={v.uen} onChange={(e) => setV({ ...v, uen: e.target.value })} /></div>
          <div className="flex items-center gap-3"><Switch checked={v.gstRegistered} onCheckedChange={(b) => setV({ ...v, gstRegistered: b })} /><Label>GST registered</Label></div>
          <div><Label>Payment terms (days)</Label><Input type="number" min={0} value={v.paymentTermsDays} onChange={(e) => setV({ ...v, paymentTermsDays: Number(e.target.value) })} /></div>
          <div><Label>Contact email</Label><Input type="email" value={v.contactEmail} onChange={(e) => setV({ ...v, contactEmail: e.target.value })} /></div>
          <div><Label>Bank account (dev plaintext)</Label><Input value={v.bankAccount} onChange={(e) => setV({ ...v, bankAccount: e.target.value })} /></div>
          <div><Label>Xero contact id</Label><Input value={v.xeroContactId} onChange={(e) => setV({ ...v, xeroContactId: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => props.onClose()}>Cancel</Button>
          <Button onClick={submit} disabled={pending || !v.name.trim()}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
