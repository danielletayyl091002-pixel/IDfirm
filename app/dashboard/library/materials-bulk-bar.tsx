"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { BulkActionsBar } from "@/components/ui/bulk-actions-bar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/sonner";
import { MATERIAL_CATEGORIES } from "@/lib/validation/material";
import {
  bulkDeleteMaterialsAction, bulkSetMaterialsHdbAction, bulkSetMaterialsCategoryAction,
} from "./actions";

/**
 * Bulk bar for the materials tab. Encapsulates selection-aware batch
 * actions (delete / HDB toggle / category change) so the list component
 * stays under the 300-line cap.
 */
export function MaterialsBulkBar({
  selected,
  onClear,
}: {
  selected: Set<string>;
  onClear: () => void;
}) {
  const router = useRouter();

  async function bulkDelete() {
    const res = await bulkDeleteMaterialsAction(Array.from(selected));
    if (!res.ok) toast.error("Bulk delete failed", { description: res.details ?? res.error });
    else { toast.success(`Deleted ${res.affected} material${res.affected === 1 ? "" : "s"}`); onClear(); router.refresh(); }
  }
  async function bulkHdb(next: boolean) {
    const res = await bulkSetMaterialsHdbAction(Array.from(selected), next);
    if (!res.ok) toast.error("Bulk HDB toggle failed", { description: res.details ?? res.error });
    else { toast.success(`${next ? "Marked" : "Unmarked"} ${res.affected} as HDB-approved`); onClear(); router.refresh(); }
  }
  async function bulkCategory(cat: string) {
    const res = await bulkSetMaterialsCategoryAction(Array.from(selected), cat);
    if (!res.ok) toast.error("Bulk category change failed", { description: res.details ?? res.error });
    else { toast.success(`Changed ${res.affected} to ${cat}`); onClear(); router.refresh(); }
  }

  return (
    <BulkActionsBar
      selectedCount={selected.size}
      entityLabelSingular="material"
      entityLabelPlural="materials"
      onClear={onClear}
      onConfirmDelete={bulkDelete}
      additionalActions={
        <>
          <Button size="sm" variant="outline" onClick={() => bulkHdb(true)}>Mark HDB ✓</Button>
          <Button size="sm" variant="outline" onClick={() => bulkHdb(false)}>Unmark HDB</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline">Change category…</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {MATERIAL_CATEGORIES.map((c) => (
                <DropdownMenuItem key={c} onSelect={() => bulkCategory(c)}>{c}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    />
  );
}
