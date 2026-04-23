"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquare, ExternalLink, Loader2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { markCommsRepliedAction } from "../actions";
import type { TodayView } from "@/lib/db/queries/today-view";

export function CommsSection({ rows }: { rows: TodayView["unrespondedClientMessages"] }) {
  if (rows.length === 0) return null;
  return (
    <section id="comms" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader title="Unresponded client messages" subtitle={`${rows.length} awaiting reply`} />
        <ContentCardBody>
          <ul className="space-y-2">
            {rows.map((m) => <CommRow key={m.id} msg={m} />)}
          </ul>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

function CommRow({ msg }: { msg: TodayView["unrespondedClientMessages"][number] }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function markReplied() {
    setPending(true);
    try {
      const res = await markCommsRepliedAction(msg.id);
      if (res.ok) { toast.success("Marked as replied"); router.refresh(); }
      else toast.error("Couldn't mark", { description: "message" in res ? res.message : res.error });
    } finally { setPending(false); }
  }

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-background p-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <MessageSquare className="h-3 w-3" />
          <span className="font-medium text-foreground">{msg.clientName}</span>
          {msg.projectName && <span>· {msg.projectName}</span>}
          <span className="tabular-nums">· {msg.hoursSince}h ago</span>
        </div>
        <div className="mt-1 line-clamp-2 text-sm">{msg.preview}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button size="sm" variant="outline" onClick={markReplied} disabled={pending}>
          {pending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Check className="mr-1 h-3 w-3" />}
          Mark replied
        </Button>
        <Link href="/dashboard/comms" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
          <ExternalLink className="h-3 w-3" /> Open
        </Link>
      </div>
    </li>
  );
}
