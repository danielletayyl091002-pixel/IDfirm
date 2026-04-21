"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { updateLeadStatusAction, assignLeadAction } from "../actions";

export function LeadActions({
  leadId,
  currentStatus,
  currentAssignee,
  users,
}: {
  leadId: string;
  currentStatus: string;
  currentAssignee: string | null;
  users: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  async function setStatus(status: "qualified" | "lost") {
    startTransition(async () => {
      const res = await updateLeadStatusAction(leadId, { status });
      if (!res.ok) toast.error("Update failed", { description: res.error ?? "RLS denied" });
      else toast.success(`Lead ${status === "qualified" ? "qualified" : "rejected"}`);
      router.refresh();
    });
  }

  async function assign(userId: string) {
    startTransition(async () => {
      const res = await assignLeadAction(leadId, { userId });
      if (!res.ok) toast.error("Assignment failed", { description: res.error ?? "RLS denied" });
      else toast.success("Assigned");
      router.refresh();
    });
  }

  const canQualify = currentStatus === "new";
  const canReject = currentStatus !== "lost" && currentStatus !== "won";

  return (
    <div className="flex items-center gap-2">
      <Select value={currentAssignee ?? ""} onValueChange={(v) => v && assign(v)}>
        <SelectTrigger className="w-52"><SelectValue placeholder="Assign designer…" /></SelectTrigger>
        <SelectContent>
          {users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button size="sm" variant="outline" disabled={!canQualify || pending} onClick={() => setStatus("qualified")}>
        Qualify
      </Button>
      <Button size="sm" variant="destructive" disabled={!canReject || pending} onClick={() => setStatus("lost")}>
        Reject
      </Button>
    </div>
  );
}
