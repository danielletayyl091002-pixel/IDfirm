"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip, Plus } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { attachIncidentDocumentAction } from "../../../actions";

type Attachment = {
  documentId: string;
  attachedAt: string;
  attachedByUserId: string | null;
  caption: string | null;
};

export function AttachmentsTab({
  incidentId, attachments, canEdit,
}: { incidentId: string; attachments: Attachment[]; canEdit: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [docId, setDocId] = React.useState("");
  const [caption, setCaption] = React.useState("");
  const [pending, setPending] = React.useState(false);

  async function attach() {
    if (!docId.trim()) { toast.error("Document ID required."); return; }
    setPending(true);
    try {
      const r = await attachIncidentDocumentAction(incidentId, docId.trim(), caption.trim() || null);
      if (r && "ok" in r && r.ok) {
        toast.success("Attached");
        setDocId(""); setCaption(""); setOpen(false);
        router.refresh();
      } else {
        toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
      }
    } finally { setPending(false); }
  }

  return (
    <ContentCard>
      <ContentCardHeader
        title="Attachments"
        subtitle={`${attachments.length} document${attachments.length === 1 ? "" : "s"}`}
      />
      <ContentCardBody>
        {canEdit && !open && (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="mb-3">
            <Plus className="mr-1 h-3 w-3" /> Attach document
          </Button>
        )}
        {open && (
          <div className="mb-4 rounded-md border bg-muted/30 p-3">
            <div className="grid gap-2 md:grid-cols-2">
              <div>
                <Label>Document ID</Label>
                <Input value={docId} onChange={(e) => setDocId(e.target.value)} placeholder="UUID from /dashboard/documents" />
              </div>
              <div>
                <Label>Caption (optional)</Label>
                <Input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} />
              </div>
            </div>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={attach} disabled={pending || !docId.trim()}>
                {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Attach
              </Button>
              <Button size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            </div>
          </div>
        )}
        {attachments.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No attachments yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {attachments.map((a) => (
              <li key={a.documentId} className="flex items-center justify-between gap-3 rounded-md border bg-background p-2">
                <div className="flex items-center gap-2">
                  <Paperclip className="h-3 w-3 text-muted-foreground" />
                  <a href={`/dashboard/documents?id=${a.documentId}`} className="text-primary hover:underline font-mono text-xs">
                    {a.documentId.slice(0, 8)}…
                  </a>
                  {a.caption && <span className="text-xs text-muted-foreground">— {a.caption}</span>}
                </div>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {new Date(a.attachedAt).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
