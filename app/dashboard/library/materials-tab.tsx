"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Checkbox } from "@/components/ui/checkbox";
import { MaterialDialog } from "./material-dialog";
import { CsvImportDialog } from "./csv-import-dialog";
import { MaterialsBulkBar } from "./materials-bulk-bar";
import { deleteMaterialAction, importMaterialsCsvAction } from "./actions";
import type { MaterialRow } from "@/lib/validation/material";
import { MATERIAL_CATEGORIES } from "@/lib/validation/material";
import { centsToSgd } from "@/lib/utils";
import { toast } from "@/components/ui/sonner";
import { Trash2, Pencil, Plus, Upload, Download, Boxes } from "lucide-react";
import { OverflowMenu } from "@/components/ui/overflow-menu";

type OptimisticAction =
  | { type: "create"; row: MaterialRow }
  | { type: "update"; row: MaterialRow }
  | { type: "delete"; id: string };

function applyOptimistic(rows: MaterialRow[], action: OptimisticAction): MaterialRow[] {
  if (action.type === "create") return [action.row, ...rows];
  if (action.type === "update") return rows.map((r) => (r.id === action.row.id ? action.row : r));
  return rows.filter((r) => r.id !== action.id);
}

export function MaterialsTab(props: {
  initialRows: MaterialRow[];
  nextCursor: string | null;
  initialSearch: string;
  initialCategory: string;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [rows, updateOptimistic] = React.useOptimistic(props.initialRows, applyOptimistic);
  const [pending, startTransition] = React.useTransition();
  const [editing, setEditing] = React.useState<MaterialRow | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [search, setSearch] = React.useState(props.initialSearch);

  function applyFilters(next: { q?: string; category?: string }) {
    const params = new URLSearchParams(sp);
    params.set("tab", "materials");
    params.delete("cursor");
    if (next.q !== undefined) next.q ? params.set("q", next.q) : params.delete("q");
    if (next.category !== undefined) next.category ? params.set("category", next.category) : params.delete("category");
    router.push(`/dashboard/library?${params.toString()}`);
  }

  async function handleDelete(id: string) {
    await new Promise<void>((resolve) => {
      startTransition(async () => {
        updateOptimistic({ type: "delete", id });
        const res = await deleteMaterialAction(id);
        if (!res.ok) {
          toast.error("Delete failed", { description: "RLS denied or row missing. UI reverted." });
        } else {
          toast.success("Material deleted");
        }
        router.refresh();
        resolve();
      });
    });
  }

  // ─── Bulk selection state (page-scoped; resets on page change) ────────
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  React.useEffect(() => setSelected(new Set()), [props.initialRows]);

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

  // Bulk action handlers live in materials-bulk-bar.tsx to keep this file
  // under the 300-line cap; it receives the selection set and clears it
  // after each successful batch.

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyFilters({ q: search });
          }}
          className="flex items-center gap-2"
        >
          <Input
            placeholder="Search SKU or description…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-72"
          />
          <Button type="submit" variant="secondary" size="sm">Search</Button>
        </form>
        <Select
          value={props.initialCategory || "all"}
          onValueChange={(v) => applyFilters({ category: v === "all" ? "" : v })}
        >
          <SelectTrigger className="w-48"><SelectValue placeholder="All categories" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {MATERIAL_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" className="bg-primary text-primary-foreground active:scale-[0.98] transition-transform duration-100" onClick={() => setCreating(true)}>
            <Plus className="mr-1 h-4 w-4" /> Add material
          </Button>
          <OverflowMenu
            items={[
              { label: "Import CSV", icon: Upload, onSelect: () => setImporting(true) },
              { label: "Export CSV", icon: Download, href: "/api/library/export?kind=materials" },
            ]}
          />
        </div>
      </div>

      <div className="rounded-2xl border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allChecked ? true : someChecked ? "indeterminate" : false}
                  onCheckedChange={toggleAll}
                  aria-label="Select all materials on this page"
                />
              </TableHead>
              <TableHead>Category</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead className="text-right">Unit cost (SGD)</TableHead>
              <TableHead className="text-right">Markup %</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>HDB</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="py-0">
                  <EmptyState
                    icon={Boxes}
                    title={props.initialSearch || props.initialCategory ? "No materials match these filters" : "No materials yet"}
                    description={props.initialSearch || props.initialCategory
                      ? "Try clearing the search or category filter."
                      : "Add materials manually or import a CSV to start building quotes from your catalog."}
                    cta={!props.initialSearch && !props.initialCategory && (
                      <div className="flex gap-2">
                        <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Add material</Button>
                        <Button variant="outline" onClick={() => setImporting(true)}><Upload className="mr-1 h-4 w-4" />Import CSV</Button>
                      </div>
                    )}
                  />
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id} className={pending ? "opacity-60" : undefined} data-state={selected.has(r.id) ? "selected" : undefined}>
                <TableCell>
                  <Checkbox
                    checked={selected.has(r.id)}
                    onCheckedChange={() => toggleRow(r.id)}
                    aria-label={`Select ${r.description}`}
                  />
                </TableCell>
                <TableCell>{r.category}</TableCell>
                <TableCell className="font-mono text-xs">{r.sku ?? "—"}</TableCell>
                <TableCell className="max-w-sm truncate">{r.description}</TableCell>
                <TableCell>{r.unit}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{centsToSgd(r.unitCostCents)}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{(r.markupPctBps / 100).toFixed(2)}</TableCell>
                <TableCell className="max-w-[160px] truncate">{r.vendor ?? "—"}</TableCell>
                <TableCell>{r.hdbApproved ? "✓" : "—"}</TableCell>
                <TableCell className="text-right">
                  <span className="inline-flex opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                    <Button size="icon" variant="ghost" aria-label="Edit material" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => setEditing(r)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <ConfirmDialog
                      trigger={<Button size="icon" variant="ghost" aria-label="Delete material" className="h-7 w-7 text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>}
                      title={`Delete ${r.description}?`}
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
              p.set("tab", "materials");
              p.set("cursor", props.nextCursor!);
              return `/dashboard/library?${p.toString()}`;
            })()}
          >
            <Button variant="outline" size="sm">Next page →</Button>
          </Link>
        )}
      </div>

      {creating && (
        <MaterialDialog
          mode="create"
          onClose={(saved) => {
            setCreating(false);
            if (saved) {
              toast.success("Material created");
              startTransition(() => {
                updateOptimistic({ type: "create", row: saved });
                router.refresh();
              });
            }
          }}
        />
      )}
      {editing && (
        <MaterialDialog
          mode="edit"
          row={editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) {
              toast.success("Material updated");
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
          kind="materials"
          importAction={importMaterialsCsvAction}
          onClose={() => {
            setImporting(false);
            router.refresh();
          }}
        />
      )}

      <MaterialsBulkBar selected={selected} onClear={() => setSelected(new Set())} />
    </div>
  );
}
