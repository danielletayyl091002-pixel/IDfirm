"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/sonner";
import { executePaymentRunAction } from "../actions";

export function ExecuteButton({ runId, status }: { runId: string; status: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const canExec = status === "draft" || status === "scheduled";

  async function exec() {
    await new Promise<void>((resolve) => {
      start(async () => {
        const res = await executePaymentRunAction(runId);
        if (res.ok) { toast.success(`Marked ${res.marked} invoice(s) as paid`); router.refresh(); }
        else toast.error("Execute failed", { description: res.error });
        resolve();
      });
    });
  }

  return (
    <ConfirmDialog
      trigger={
        <Button disabled={pending || !canExec}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Execute run
        </Button>
      }
      title="Execute this payment run?"
      description="All invoices attached to this run will be marked as paid and the run will be closed. This cannot be undone."
      confirmLabel="Execute"
      disabled={pending || !canExec}
      onConfirm={exec}
    />
  );
}
