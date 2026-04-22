"use client";

import * as React from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Sticky footer that appears when >=1 row is selected on a list page.
 * Provides one destructive batch action behind a single AlertDialog.
 *
 * The trigger can be extended later (e.g., batch status transition) — for now
 * the common case is batch delete.
 */
export function BulkActionsBar({
  selectedCount,
  entityLabelSingular,
  entityLabelPlural,
  onClear,
  onConfirmDelete,
}: {
  selectedCount: number;
  entityLabelSingular: string;
  entityLabelPlural: string;
  onClear: () => void;
  onConfirmDelete: () => void | Promise<void>;
}) {
  const [pending, setPending] = React.useState(false);
  if (selectedCount === 0) return null;

  async function handleDelete(e: React.MouseEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    try { await onConfirmDelete(); } finally { setPending(false); }
  }

  const label = selectedCount === 1 ? entityLabelSingular : entityLabelPlural;

  return (
    <div className="sticky bottom-4 z-30 mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-full border bg-background/95 px-5 py-2 shadow-lg backdrop-blur">
      <span className="text-sm"><b>{selectedCount}</b> {label} selected</span>
      <div className="flex items-center gap-2">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button size="sm" variant="destructive" disabled={pending}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete selected
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {selectedCount} {label}?</AlertDialogTitle>
              <AlertDialogDescription>
                This cannot be undone. Rows referenced by existing records (quotes, POs, invoices) may fail to delete due to foreign-key constraints — those will be skipped and reported.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDelete}
                disabled={pending}
                className={cn(buttonVariants({ variant: "destructive" }))}
              >
                {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Button size="icon" variant="ghost" aria-label="Clear selection" onClick={onClear} disabled={pending}>
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
