"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { BulkActionsBar } from "@/components/ui/bulk-actions-bar";
import { SortableHeader } from "@/components/ui/sortable-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/sonner";
import { centsToSgd } from "@/lib/utils";
import type { ProjectListRow } from "@/lib/db/queries/projects";
import { PHASE_LABELS } from "@/lib/project-execution/phases";
import { bulkSetProjectStatusAction } from "./actions";

const STATUSES = ["active", "on_hold", "completed", "cancelled"] as const;

export function ProjectsTableClient({ rows }: { rows: ProjectListRow[] }) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  React.useEffect(() => setSelected(new Set()), [rows]);

  function toggleRow(id: string) {
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function toggleAll() {
    setSelected((s) => s.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));
  }
  const allChecked = rows.length > 0 && selected.size === rows.length;
  const someChecked = selected.size > 0 && selected.size < rows.length;

  async function bulkStatus(status: "active" | "on_hold" | "completed" | "cancelled") {
    const reason = status === "on_hold"
      ? window.prompt("Reason for hold? (shown on project detail; optional)") ?? null
      : null;
    const res = await bulkSetProjectStatusAction(Array.from(selected), status, reason);
    if (!res.ok) toast.error("Bulk status change failed", { description: res.details ?? res.error });
    else { toast.success(`Set ${res.affected} to ${status}`); setSelected(new Set()); router.refresh(); }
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
                  aria-label="Select all projects on this page"
                />
              </TableHead>
              <TableHead><SortableHeader field="name" label="Project" /></TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Phase</TableHead>
              <TableHead>Status</TableHead>
              <TableHead><SortableHeader field="target_completion_date" label="Target completion" /></TableHead>
              <TableHead className="text-right">Budget</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead><SortableHeader field="created_at" label="Created" /></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} data-state={selected.has(r.id) ? "selected" : undefined}>
                <TableCell>
                  <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleRow(r.id)} aria-label={`Select ${r.name}`} />
                </TableCell>
                <TableCell>
                  <Link href={`/dashboard/projects/${r.id}` as never} className="font-medium text-primary underline-offset-2 hover:underline">{r.name}</Link>
                  {r.propertyAddress && <div className="text-xs text-muted-foreground">{r.propertyAddress}</div>}
                </TableCell>
                <TableCell>{r.clientName}</TableCell>
                <TableCell>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{PHASE_LABELS[r.currentPhase]}</span>
                </TableCell>
                <TableCell className="capitalize">{r.status.replace("_", " ")}</TableCell>
                <TableCell className="text-xs tabular-nums">{r.targetCompletionDate ?? "—"}</TableCell>
                <TableCell className="text-right font-mono tabular-nums">{r.budgetTotalCents > 0 ? centsToSgd(r.budgetTotalCents) : "—"}</TableCell>
                <TableCell className="text-xs">{r.ownerName ?? "—"}</TableCell>
                <TableCell className="text-xs text-muted-foreground tabular-nums">{new Date(r.createdAt).toLocaleDateString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <BulkActionsBar
        selectedCount={selected.size}
        entityLabelSingular="project"
        entityLabelPlural="projects"
        onClear={() => setSelected(new Set())}
        // Projects are NEVER bulk-deleted from the UI — they're the audit
        // trail for real physical work. Status change is the only batch op.
        additionalActions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline">Change status…</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {STATUSES.map((s) => (
                <DropdownMenuItem key={s} onSelect={() => bulkStatus(s)}>{s.replace("_", " ")}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />
    </>
  );
}
