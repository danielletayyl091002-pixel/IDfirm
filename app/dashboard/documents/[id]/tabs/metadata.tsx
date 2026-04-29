"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { updateDisplayNameAction, moveDocumentAction } from "../../actions";

export function MetadataTab({
  id, displayName, originalFilename, folderId, folders, sourceChannel,
  associatedProjectId, mimeType, sizeBytes, extractedDataSource, currentVersion,
  canManage,
}: {
  id: string;
  displayName: string | null;
  originalFilename: string | null;
  folderId: string | null;
  folders: { id: string; name: string }[];
  sourceChannel: string;
  associatedProjectId: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  extractedDataSource: string;
  currentVersion: number | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [name, setName] = React.useState(displayName ?? "");
  const [folder, setFolder] = React.useState(folderId ?? "");
  const [pending, setPending] = React.useState(false);

  async function saveName() {
    setPending(true);
    try {
      const res = await updateDisplayNameAction(id, name.trim() || null);
      if (res.ok) { toast.success("Display name saved"); router.refresh(); }
      else toast.error("Save failed");
    } catch (e) {
      toast.error("Save failed", { description: (e as Error).message });
    } finally { setPending(false); }
  }

  async function saveFolder(next: string) {
    setFolder(next);
    setPending(true);
    try {
      const res = await moveDocumentAction(id, next || null);
      if (res.ok) { toast.success("Folder updated"); router.refresh(); }
      else toast.error("Update failed");
    } catch (e) {
      toast.error("Update failed", { description: (e as Error).message });
    } finally { setPending(false); }
  }

  return (
    <ContentCard>
      <ContentCardHeader title="Metadata" subtitle="Editable + read-only document fields" />
      <ContentCardBody>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label>Display name</Label>
            <div className="flex gap-2">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={originalFilename ?? "Untitled"} />
              <Button onClick={saveName} disabled={pending || !canManage} size="sm">
                {pending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}Save
              </Button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Falls back to the original filename when blank.
            </p>
          </div>
          <div>
            <Label>Folder</Label>
            <select
              value={folder}
              onChange={(e) => saveFolder(e.target.value)}
              disabled={!canManage || pending}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value="">All documents (no folder)</option>
              {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </div>
          <ReadOnly label="Source channel" value={sourceChannel} />
          <ReadOnly label="Associated project" value={associatedProjectId ?? "—"} />
          <ReadOnly label="MIME type" value={mimeType ?? "—"} />
          <ReadOnly label="Size" value={sizeBytes ? `${(sizeBytes / 1024).toFixed(1)} KB` : "—"} />
          <ReadOnly label="Extracted data source" value={extractedDataSource} />
          <ReadOnly label="Current version" value={currentVersion ? `v${currentVersion}` : "—"} />
          <ReadOnly label="Original filename" value={originalFilename ?? "—"} />
        </div>
      </ContentCardBody>
    </ContentCard>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <Label className="text-muted-foreground">{label}</Label>
      <p className="text-sm">{value}</p>
    </div>
  );
}
