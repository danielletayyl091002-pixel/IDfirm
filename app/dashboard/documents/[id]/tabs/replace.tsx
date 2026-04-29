"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { replaceDocumentAction } from "../../actions";

export function ReplaceTab({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [file, setFile] = React.useState<File | null>(null);
  const [reason, setReason] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [over, setOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  async function submit() {
    if (!file) { toast.error("Pick a file"); return; }
    setPending(true);
    try {
      const fd = new FormData();
      fd.append("documentId", documentId);
      fd.append("file", file);
      if (reason.trim()) fd.append("replacementReason", reason.trim());
      const res = await replaceDocumentAction(fd);
      if (res.ok) {
        toast.success(`Replaced — now v${res.versionNumber}`);
        setFile(null); setReason("");
        router.refresh();
      } else toast.error("Replace failed", { description: res.error });
    } catch (e) {
      toast.error("Replace failed", { description: (e as Error).message });
    } finally { setPending(false); }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setOver(false);
    const f = Array.from(e.dataTransfer.files)[0];
    if (f) setFile(f);
  }

  return (
    <ContentCard>
      <ContentCardHeader title="Replace" subtitle="Upload a new file as the next version" />
      <ContentCardBody>
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={`mb-3 flex flex-col items-center justify-center gap-2 rounded-md border border-dashed py-8 text-sm ${
            over ? "border-emerald-500 bg-emerald-500/5" : "border-muted-foreground/40"
          }`}
        >
          <UploadCloud className="h-6 w-6 text-muted-foreground" />
          <p className="text-muted-foreground">
            {file ? `${file.name} · ${(file.size / 1024).toFixed(1)} KB` : "Drag a file here or"}
          </p>
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {!file && (
            <Button type="button" size="sm" variant="outline" onClick={() => inputRef.current?.click()}>
              Choose file
            </Button>
          )}
        </div>
        <div className="mb-3">
          <Label>Reason (optional)</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this being replaced?" />
        </div>
        <Button onClick={submit} disabled={pending || !file}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Replace document
        </Button>
      </ContentCardBody>
    </ContentCard>
  );
}
