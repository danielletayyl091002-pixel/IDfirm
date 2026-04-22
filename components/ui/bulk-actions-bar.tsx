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
 * Default action is batch delete behind a confirmation dialog. Callers can
 * render additional non-destructive batch actions (status toggles, category
 * changes) via `additionalActions` — those get rendered BEFORE the Delete
 * button so the destructive action is always last.
 *
 * Omit onConfirmDelete to render a bar without delete (e.g., comms, where
 * the primary batch action is mark-read, not delete).
 */
export function BulkActionsBar({
  selectedCount,
  entityLabelSingular,
  entityLabelPlural,
  onClear,
  onConfirmDelete,
  additionalActions,
  deleteDescription,
}: {
  selectedCount: number;
  entityLabelSingular: string;
  entityLabelPlural: string;
  onClear: () => void;
  onConfirmDelete?: () => void | Promise<void>;
  additionalActions?: React.ReactNode;
  deleteDescription?: React.ReactNode;
}) {
  const [pending, setPending] = React.useState(false);
  if (selectedCount === 0) return null;

  async function handleDelete(e: React.MouseEvent) {
    e.preventDefault();
    if (pending || !onConfirmDelete) return;
    setPending(true);
    try { await onConfirmDelete(); } finally { setPending(false); }
  }

  const label = selectedCount === 1 ? entityLabelSingular : entityLabelPlural;

  return (
    <div className="sticky bottom-4 z-30 mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-full border bg-background/95 px-5 py-2 shadow-lg backdrop-blur">
      <span className="text-sm"><b>{selectedCount}</b> {label} selected</span>
      <div className="flex flex-wrap items-center gap-2">
        {additionalActions}
        {onConfirmDelete && (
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
                  {deleteDescription ?? "This cannot be undone. Rows referenced by existing records (quotes, POs, invoices) may fail to delete due to foreign-key constraints — the entire batch will roll back in that case."}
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
        )}
        <Button size="icon" variant="ghost" aria-label="Clear selection" onClick={onClear} disabled={pending}>
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
