"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { setCommStatusAction } from "../actions";

export function MessageActions({ id, direction, currentStatus }: { id: string; direction: string; currentStatus: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  function set(s: "sent" | "delivered" | "read" | "failed") {
    start(async () => {
      const res = await setCommStatusAction(id, s);
      if (res.ok) { toast.success(`Status → ${s}`); router.refresh(); }
    });
  }
  return (
    <div className="flex items-center gap-2">
      {direction === "outbound" && currentStatus === "queued" && (
        <>
          <Button size="sm" variant="outline" onClick={() => set("sent")} disabled={pending}>Mark sent</Button>
          <Button size="sm" variant="destructive" onClick={() => set("failed")} disabled={pending}>Mark failed</Button>
        </>
      )}
      {direction === "inbound" && currentStatus !== "read" && (
        <Button size="sm" variant="outline" onClick={() => set("read")} disabled={pending}>Mark read</Button>
      )}
    </div>
  );
}
