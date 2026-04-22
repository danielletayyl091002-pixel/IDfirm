"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { BulkActionsBar } from "@/components/ui/bulk-actions-bar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/sonner";
import { bulkMarkCommsReadAction, bulkSetOutboundStatusAction } from "./actions";

type Row = {
  id: string;
  direction: string;
  channel: string;
  subject: string | null;
  body: string;
  status: string;
  createdAt: Date | string;
  clientName: string | null;
};

export function CommsTableClient({ rows }: { rows: Row[] }) {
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

  // Compute whether selection contains inbound / outbound to enable the
  // right batch actions.
  const selectedRows = rows.filter((r) => selected.has(r.id));
  const hasInbound = selectedRows.some((r) => r.direction === "inbound");
  const hasOutbound = selectedRows.some((r) => r.direction === "outbound");

  async function bulkMarkRead() {
    const ids = selectedRows.filter((r) => r.direction === "inbound").map((r) => r.id);
    if (ids.length === 0) { toast.error("No inbound messages selected"); return; }
    const res = await bulkMarkCommsReadAction(ids);
    if (!res.ok) toast.error("Bulk mark-read failed", { description: res.details ?? res.error });
    else { toast.success(`Marked ${res.affected} as read`); setSelected(new Set()); router.refresh(); }
  }

  async function bulkSetStatus(status: "queued" | "sent" | "failed" | "delivered") {
    const ids = selectedRows.filter((r) => r.direction === "outbound").map((r) => r.id);
    if (ids.length === 0) { toast.error("No outbound messages selected"); return; }
    const res = await bulkSetOutboundStatusAction(ids, status);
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
                  aria-label="Select all messages on this page"
                />
              </TableHead>
              <TableHead>When</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Dir</TableHead>
              <TableHead>Channel</TableHead>
              <TableHead>Subject / preview</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} data-state={selected.has(r.id) ? "selected" : undefined}>
                <TableCell>
                  <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleRow(r.id)} aria-label={`Select message ${r.id.slice(0, 8)}`} />
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</TableCell>
                <TableCell>{r.clientName ?? "—"}</TableCell>
                <TableCell>{r.direction}</TableCell>
                <TableCell>{r.channel}</TableCell>
                <TableCell className="max-w-md truncate">
                  <Link href={`/dashboard/comms/${r.id}` as never} className="underline">
                    {r.subject ?? r.body.slice(0, 120)}
                  </Link>
                </TableCell>
                <TableCell className="text-xs">{r.status}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <BulkActionsBar
        selectedCount={selected.size}
        entityLabelSingular="message"
        entityLabelPlural="messages"
        onClear={() => setSelected(new Set())}
        // No bulk delete for comms — messages are audit trail and should
        // not be destroyed in bulk from the UI.
        additionalActions={
          <>
            {hasInbound && <Button size="sm" variant="outline" onClick={bulkMarkRead}>Mark inbound read</Button>}
            {hasOutbound && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline">Set outbound status…</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {(["queued", "sent", "failed", "delivered"] as const).map((s) => (
                    <DropdownMenuItem key={s} onSelect={() => bulkSetStatus(s)}>{s}</DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      />
    </>
  );
}
