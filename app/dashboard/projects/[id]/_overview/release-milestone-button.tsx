"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { releaseDepositAtMilestoneAction } from "@/app/dashboard/disputes/actions";

export function ReleaseMilestoneButton({
  protectionId, milestoneId,
}: { protectionId: string; milestoneId: string }) {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [pending, setPending] = React.useState(false);

  async function release() {
    if (!window.confirm("Release deposit at this milestone? This is recorded in the protection ledger.")) return;
    setPending(true);
    try {
      const r = await releaseDepositAtMilestoneAction(protectionId, milestoneId, params.id, null);
      if (r && "ok" in r && r.ok) { toast.success("Released"); router.refresh(); }
      else toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
    } finally { setPending(false); }
  }

  return (
    <Button size="sm" variant="outline" onClick={release} disabled={pending}>
      {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Release
    </Button>
  );
}
