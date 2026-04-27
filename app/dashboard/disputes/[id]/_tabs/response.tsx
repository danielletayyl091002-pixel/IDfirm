"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, Send } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { draftResponseAction, sendResponseAction } from "../../actions";
import type { DisputeRow } from "@/lib/db/queries/disputes";

export function ResponseTab({
  dispute, canRespond,
}: { dispute: DisputeRow; canRespond: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = React.useState(dispute.responseDraft ?? "");
  const [pending, setPending] = React.useState<"save" | "send" | null>(null);
  const sent = !!dispute.responseSentAt;

  async function save() {
    if (!draft.trim()) { toast.error("Draft cannot be empty."); return; }
    setPending("save");
    try {
      const r = await draftResponseAction(dispute.id, draft);
      if (r && "ok" in r && r.ok) { toast.success("Draft saved"); router.refresh(); }
      else toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
    } finally { setPending(null); }
  }

  async function send() {
    setPending("send");
    try {
      const r = await sendResponseAction(dispute.id);
      if (r && "ok" in r && r.ok) { toast.success("Response sent"); router.refresh(); }
      else toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
    } finally { setPending(null); }
  }

  return (
    <ContentCard>
      <ContentCardHeader
        title="Response"
        subtitle={sent
          ? `Sent ${new Date(dispute.responseSentAt!).toLocaleString()}`
          : "Draft and send the firm's response."}
      />
      <ContentCardBody>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={10} maxLength={20000}
          disabled={!canRespond || sent}
          placeholder="Draft the firm's formal response to this dispute…"
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
        />
        {!canRespond && (
          <p className="mt-2 text-xs text-muted-foreground">Your role cannot respond to disputes.</p>
        )}
        {canRespond && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={save} disabled={pending !== null || sent}>
              {pending === "save" ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : <Save className="mr-2 h-3 w-3" />}
              Save draft
            </Button>
            <Button size="sm" onClick={send} disabled={pending !== null || sent || !dispute.responseDraft}>
              {pending === "send" ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : <Send className="mr-2 h-3 w-3" />}
              Send response
            </Button>
            {sent && <span className="text-xs text-success">Sent</span>}
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
