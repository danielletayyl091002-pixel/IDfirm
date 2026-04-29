"use client";

import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { docLabel, type DocCardRow } from "../_shared/types";

export function ListView({
  rows, selected, onToggle,
}: {
  rows: DocCardRow[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const someChecked = selected.size > 0 && !allChecked;

  function toggleAll() {
    // The browser owns selection; emit per-row toggles to keep the API tight.
    if (allChecked) for (const r of rows) onToggle(r.id);
    else for (const r of rows) if (!selected.has(r.id)) onToggle(r.id);
  }

  return (
    <div className="rounded-2xl border bg-card shadow-sm">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">
              <Checkbox
                checked={allChecked ? true : someChecked ? "indeterminate" : false}
                onCheckedChange={toggleAll}
                aria-label="Select all"
              />
            </TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Source</TableHead>
            <TableHead>Routing</TableHead>
            <TableHead>Received</TableHead>
            <TableHead>Size</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id} data-state={selected.has(r.id) ? "selected" : undefined}>
              <TableCell>
                <Checkbox
                  checked={selected.has(r.id)}
                  onCheckedChange={() => onToggle(r.id)}
                  aria-label={`Select ${docLabel(r)}`}
                />
              </TableCell>
              <TableCell className="font-medium">
                <Link href={`/dashboard/documents/${r.id}` as never} className="hover:underline">
                  {docLabel(r)}
                </Link>
              </TableCell>
              <TableCell className="text-xs">{r.sourceChannel}</TableCell>
              <TableCell className="text-xs">{r.routingStatus}</TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {new Date(r.receivedAt).toLocaleString()}
              </TableCell>
              <TableCell className="text-xs">
                {r.sizeBytes ? `${(r.sizeBytes / 1024).toFixed(1)} KB` : "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
