"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { restoreVersionAction } from "../../actions";

type Row = {
  id: string;
  versionNumber: number;
  isCurrent: boolean;
  mimeType: string | null;
  fileSizeBytes: number | null;
  fileUrl: string;
  uploadedAt: string;
  replacementReason: string | null;
};

export function VersionsTab({
  documentId, versions, canRestore,
}: {
  documentId: string;
  versions: Row[];
  canRestore: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState<string | null>(null);

  async function restore(versionId: string) {
    setPending(versionId);
    try {
      const res = await restoreVersionAction(documentId, versionId);
      if (res.ok) { toast.success("Version restored"); router.refresh(); }
      else toast.error("Restore failed");
    } catch (e) {
      toast.error("Restore failed", { description: (e as Error).message });
    } finally { setPending(null); }
  }

  return (
    <ContentCard>
      <ContentCardHeader
        title="Versions"
        subtitle={`${versions.length} version${versions.length === 1 ? "" : "s"}`}
      />
      <ContentCardBody>
        <ul className="divide-y">
          {versions.map((v) => {
            const url = `/api/documents/download?path=${encodeURIComponent(v.fileUrl)}`;
            const sizeKb = v.fileSizeBytes ? (v.fileSizeBytes / 1024).toFixed(1) : null;
            return (
              <li key={v.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="font-mono text-xs">v{v.versionNumber}</span>
                {v.isCurrent && (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Current
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  {new Date(v.uploadedAt).toLocaleString()}
                  {sizeKb ? ` · ${sizeKb} KB` : ""}
                  {v.mimeType ? ` · ${v.mimeType}` : ""}
                </span>
                {v.replacementReason && (
                  <span className="text-xs italic text-muted-foreground">"{v.replacementReason}"</span>
                )}
                <div className="ml-auto flex gap-2">
                  <a href={url} className="text-xs text-primary underline" download>Download</a>
                  {!v.isCurrent && canRestore && (
                    <Button size="sm" variant="outline" onClick={() => restore(v.id)} disabled={pending === v.id}>
                      {pending === v.id && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                      Restore this version
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </ContentCardBody>
    </ContentCard>
  );
}
