"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { LaborDialog } from "./labor-dialog";
import { CsvImportDialog } from "./csv-import-dialog";
import { deleteLaborAction, importLaborCsvAction } from "./actions";
import type { LaborRow } from "@/lib/validation/labor";
import { centsToSgd } from "@/lib/utils";
import { toast } from "@/components/ui/sonner";
import { Trash2, Pencil, Plus, Upload, Download, Hammer } from "lucide-react";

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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2">
        <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
          <Upload className="mr-1 h-4 w-4" /> Import CSV
        </Button>
        <Button size="sm" variant="outline" asChild>
          <a href="/api/library/export?kind=labor"><Download className="mr-1 h-4 w-4" /> Export CSV</a>
        </Button>
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus className="mr-1 h-4 w-4" /> Add labor rate
        </Button>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Trade</TableHead>
              <TableHead className="text-right">Rate (SGD)</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-0">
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
              <TableRow key={r.id} className={pending ? "opacity-60" : undefined}>
                <TableCell className="capitalize">{r.trade}</TableCell>
                <TableCell className="text-right">{centsToSgd(r.rateCents)}</TableCell>
                <TableCell>{r.unit}</TableCell>
                <TableCell className="text-right">
                  <Button size="icon" variant="ghost" aria-label="Edit labor rate" onClick={() => setEditing(r)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <ConfirmDialog
                    trigger={<Button size="icon" variant="ghost" aria-label="Delete labor rate"><Trash2 className="h-4 w-4" /></Button>}
                    title={`Delete ${r.trade} rate?`}
                    description="This cannot be undone. Line items on existing quotes keep their stored copy."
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
    </div>
  );
}
