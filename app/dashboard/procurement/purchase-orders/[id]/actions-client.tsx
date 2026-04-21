"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { transitionPoStatusAction } from "../actions";

const NEXT: Record<string, ("sent" | "acknowledged" | "partial" | "fulfilled" | "cancelled")[]> = {
  draft: ["sent", "cancelled"],
  sent: ["acknowledged", "cancelled"],
  acknowledged: ["fulfilled", "cancelled"],
  partial: ["fulfilled", "cancelled"],
  fulfilled: [],
  cancelled: [],
};

export function PoActions({ poId, status }: { poId: string; status: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const opts = NEXT[status] ?? [];
  function go(to: (typeof opts)[number]) {
    start(async () => {
      const res = await transitionPoStatusAction(poId, to);
      if (res.ok) { toast.success(`PO → ${to}`); router.refresh(); }
      else toast.error("Transition failed", { description: res.error });
    });
  }
  return (
    <div className="flex items-center gap-2">
      {opts.map((t) => (
        <Button key={t} size="sm" variant={t === "cancelled" ? "destructive" : "default"} disabled={pending} onClick={() => go(t)}>
          Mark {t}
        </Button>
      ))}
      <Link href={`/dashboard/procurement/goods-received/new?poId=${poId}`} className="rounded-md border px-3 py-2 text-sm hover:bg-accent">Create GRN</Link>
    </div>
  );
}
