"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Checkbox } from "@/components/ui/checkbox";
import { BulkActionsBar } from "@/components/ui/bulk-actions-bar";
import { LaborDialog } from "./labor-dialog";
import { CsvImportDialog } from "./csv-import-dialog";
import { deleteLaborAction, importLaborCsvAction, bulkDeleteLaborAction } from "./actions";
import type { LaborRow } from "@/lib/validation/labor";
import { centsToSgd } from "@/lib/utils";
import { toast } from "@/components/ui/sonner";
import { Trash2, Pencil, Plus, Upload, Download, Hammer } from "lucide-react";
import { OverflowMenu } from "@/components/ui/overflow-menu";

type OptimisticAction =
  | { type: "create"; row: LaborRow }
  | { type: "update"; row: LaborRow }
  | { type: "delete"; id: string };

function applyOptimistic(rows: LaborRow[], a: OptimisticAction): LaborRow[] {
  if (a.type === "create") return [a.row, ...rows];
  if (a.type === "update") return rows.map((r) => (r.id === a.row.id ? a.row : r));
  return rows.filter((r) => r.id !== a.id);
}

export function LaborTab(props: { initialRows: LaborRow[]; nextCursor: string | null }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [rows, updateOptimistic] = React.useOptimistic(props.initialRows, applyOptimistic);
  const [pending, startTransition] = React.useTransition();
  const [editing, setEditing] = React.useState<LaborRow | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [importing, setImporting] = React.useState(false);

  async function handleDelete(id: string) {
    await new Promise<void>((resolve) => {
      startTransition(async () => {
        updateOptimistic({ type: "delete", id });
        const res = await deleteLaborAction(id);
        if (!res.ok) toast.error("Delete failed", { description: "RLS denied or row missing. UI reverted." });
        else toast.success("Labor rate deleted");
        router.refresh();
        resolve();
      });
    });
  }

  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  React.useEffect(() => setSelected(new Set()), [props.initialRows]);
  function toggleRow(id: string) {
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function toggleAll() {
    setSelected((s) => s.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));
  }
  const allChecked = rows.length > 0 && selected.size === rows.length;
  const someChecked = selected.size > 0 && selected.size < rows.length;

  async function bulkDelete() {
    const res = await bulkDeleteLaborAction(Array.from(selected));
    if (!res.ok) toast.error("Bulk delete failed", { description: res.details ?? res.error });
    else { toast.success(`Deleted ${res.affected} labor rate${res.affected === 1 ? "" : "s"}`); setSelected(new Set()); router.refresh(); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2">
        <Button size="sm" className="active:scale-[0.98] transition-transform duration-100" onClick={() => setCreating(true)}>
          <Plus className="mr-1 h-4 w-4" /> Add labor rate
        </Button>
        <OverflowMenu
          items={[
            { label: "Import CSV", icon: Upload, onSelect: () => setImporting(true) },
            { label: "Export CSV", icon: Download, href: "/api/library/export?kind=labor" },
          ]}
        />
      </div>

      <div className="rounded-2xl border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allChecked ? true : someChecked ? "indeterminate" : false}
                  onCheckedChange={toggleAll}
                  aria-label="Select all labor rates on this page"
                />
              </TableHead>
              <TableHead>Trade</TableHead>
              <TableHead className="text-right">Rate (SGD)</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-0">
                  <EmptyState
                    icon={Hammer}
                    title="No labor rates yet"
                    description="Add standard labor rates (electrical, carpentry, painting…) so quotes can pull them from a shared catalog."
                    cta={
                      <div className="flex gap-2">
                        <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Add labor rate</Button>
                        <Button variant="outline" onClick={() => setImporting(true)}><Upload className="mr-1 h-4 w-4" />Import CSV</Button>
                      </div>
                    }
                  />
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id} className={pending ? "opacity-60" : undefined} data-state={selected.has(r.id) ? "selected" : undefined}>
                <TableCell>
                  <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleRow(r.id)} aria-label={`Select ${r.trade}`} />
                </TableCell>
                <TableCell className="capitalize">{r.trade}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{centsToSgd(r.rateCents)}</TableCell>
                <TableCell>{r.unit}</TableCell>
                <TableCell className="text-right">
                  <span className="inline-flex opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                    <Button size="icon" variant="ghost" aria-label="Edit labor rate" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => setEditing(r)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <ConfirmDialog
                      trigger={<Button size="icon" variant="ghost" aria-label="Delete labor rate" className="h-7 w-7 text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>}
                      title={`Delete ${r.trade} rate?`}
                      description="This cannot be undone. Line items on existing quotes keep their stored copy."
                      confirmLabel="Delete"
                      destructive
                      onConfirm={() => handleDelete(r.id)}
                    />
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{rows.length} rows</span>
        {props.nextCursor && (
          <Link
            href={(() => {
              const p = new URLSearchParams(sp);
              p.set("tab", "labor");
              p.set("cursor", props.nextCursor!);
              return `/dashboard/library?${p.toString()}`;
            })()}
          >
            <Button variant="outline" size="sm">Next page →</Button>
          </Link>
        )}
      </div>

      {creating && (
        <LaborDialog
          mode="create"
          onClose={(saved) => {
            setCreating(false);
            if (saved) {
              toast.success("Labor rate created");
              startTransition(() => {
                updateOptimistic({ type: "create", row: saved });
                router.refresh();
              });
            }
          }}
        />
      )}
      {editing && (
        <LaborDialog
          mode="edit"
          row={editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) {
              toast.success("Labor rate updated");
              startTransition(() => {
                updateOptimistic({ type: "update", row: saved });
                router.refresh();
              });
            }
          }}
        />
      )}
      {importing && (
        <CsvImportDialog
          kind="labor"
          importAction={importLaborCsvAction}
          onClose={() => {
            setImporting(false);
            router.refresh();
          }}
        />
      )}
      <BulkActionsBar
        selectedCount={selected.size}
        entityLabelSingular="labor rate"
        entityLabelPlural="labor rates"
        onClear={() => setSelected(new Set())}
        onConfirmDelete={bulkDelete}
      />
    </div>
  );
}
