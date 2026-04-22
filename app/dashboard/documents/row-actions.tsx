"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/sonner";
import { softDeleteDocumentAction } from "./actions";

export function DocumentRowActions({ id, deleted }: { id: string; deleted: boolean }) {
  const router = useRouter();

  async function handleDelete() {
    const res = await softDeleteDocumentAction(id);
    if (res.ok) { toast.success("Document deleted"); router.refresh(); }
    else toast.error("Failed to delete document");
  }

  return (
    <div className="flex items-center justify-end gap-1">
      <Link href={`/dashboard/documents/${id}` as never}>
        <Button size="icon" variant="ghost" aria-label="Open document">
          <Eye className="h-4 w-4" />
        </Button>
      </Link>
      <ConfirmDialog
        trigger={
          <Button size="icon" variant="ghost" aria-label="Delete document" disabled={deleted}>
            <Trash2 className="h-4 w-4" />
          </Button>
        }
        title="Delete document?"
        description="The document will be soft-deleted and hidden from the default list. This cannot be undone from the UI."
        confirmLabel="Delete"
        destructive
        disabled={deleted}
        onConfirm={handleDelete}
      />
    </div>
  );
}
