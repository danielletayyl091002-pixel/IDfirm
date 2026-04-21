"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { executePaymentRunAction } from "../actions";

export function ExecuteButton({ runId, status }: { runId: string; status: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const canExec = status === "draft" || status === "scheduled";
  function exec() {
    if (!confirm("Mark all items as paid and close this run?")) return;
    start(async () => {
      const res = await executePaymentRunAction(runId);
      if (res.ok) { toast.success(`Marked ${res.marked} invoice(s) as paid`); router.refresh(); }
      else toast.error("Execute failed", { description: res.error });
    });
  }
  return <Button onClick={exec} disabled={pending || !canExec}>Execute run</Button>;
}
