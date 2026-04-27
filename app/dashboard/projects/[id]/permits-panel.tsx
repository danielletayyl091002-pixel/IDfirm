"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { detectPermitsAction } from "@/app/dashboard/permits/actions";
import { PERMIT_STATUS_LABELS, PERMIT_TYPE_LABELS } from "@/lib/permits/transitions";
import type { PermitRow } from "@/lib/db/queries/permits";

export function PermitsPanel({
  projectId, initialPermits, canCreate,
}: {
  projectId: string;
  initialPermits: PermitRow[];
  canCreate: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function detect() {
    setPending(true);
    try {
      const r = await detectPermitsAction(projectId);
      if (r.ok) {
        toast.success(`Detection complete`, {
          description: `${r.created} created · ${r.alreadyExisting} already present · ${r.detected} matched`,
        });
        router.refresh();
      } else toast.error("Detection failed", { description: "message" in r ? r.message : r.error });
    } finally { setPending(false); }
  }

  if (initialPermits.length === 0) {
    return (
      <div className="space-y-3">
        <div className="rounded-md border border-dashed p-6 text-center text-sm">
          <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
          <p className="text-muted-foreground">No permits detected yet for this project.</p>
          <Button className="mt-3" size="sm" onClick={detect} disabled={pending || !canCreate}>
            {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
            Auto-detect required permits
          </Button>
          {!canCreate && <p className="mt-2 text-xs text-muted-foreground">Your role cannot create permits.</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-end">
        <Button size="sm" variant="outline" onClick={detect} disabled={pending || !canCreate}>
          {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Re-run detection
        </Button>
      </div>
      <ul className="space-y-2">
        {initialPermits.map((p) => (
          <li key={p.id} className="rounded-md border bg-background p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/dashboard/permits/${p.id}` as never} className="font-medium hover:underline">
                  {PERMIT_TYPE_LABELS[p.permitType]}
                </Link>
                <div className="text-xs text-muted-foreground">{PERMIT_STATUS_LABELS[p.status]}{p.expiryDate ? ` · expires ${p.expiryDate}` : ""}</div>
                {p.rationale && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{p.rationale}</p>}
              </div>
              {p.leadTimeDays && <span className="shrink-0 text-[11px] text-muted-foreground">~{p.leadTimeDays}d lead</span>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
