"use client";

import * as React from "react";
import { UploadCloud, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { bulkUploadAction } from "../actions";

type FileStatus = { name: string; state: "pending" | "ok" | "error"; error?: string };

export function DropZone({
  children, folderId, projectId, onUploaded, canBulk,
}: {
  children: React.ReactNode;
  folderId: string | null;
  projectId: string | null;
  onUploaded?: () => void;
  canBulk: boolean;
}) {
  const [over, setOver] = React.useState(false);
  const [statuses, setStatuses] = React.useState<FileStatus[]>([]);
  const [pending, setPending] = React.useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    if (!canBulk) return;
    e.preventDefault();
    setOver(true);
  };
  const handleDragLeave = () => setOver(false);

  async function uploadFiles(files: File[]) {
    if (files.length === 0) return;
    setPending(true);
    setStatuses(files.map((f) => ({ name: f.name, state: "pending" })));
    try {
      const fd = new FormData();
      for (const f of files) fd.append("file", f);
      if (folderId) fd.set("folderId", folderId);
      if (projectId) fd.set("projectId", projectId);
      const res = await bulkUploadAction(fd);
      if (res.ok) {
        const okSet = new Set(res.successes.map((s) => s.filename));
        const failMap = new Map(res.failures.map((f) => [f.filename, f.error]));
        setStatuses(files.map((f) => okSet.has(f.name)
          ? { name: f.name, state: "ok" as const }
          : { name: f.name, state: "error" as const, error: failMap.get(f.name) ?? "failed" }));
        toast.success(`Uploaded ${res.successes.length}/${files.length}`);
        onUploaded?.();
      } else {
        toast.error("Upload failed", { description: res.error });
        setStatuses(files.map((f) => ({ name: f.name, state: "error", error: res.error })));
      }
    } catch (e) {
      toast.error("Upload failed", { description: (e as Error).message });
    } finally {
      setPending(false);
      setTimeout(() => setStatuses([]), 5000);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setOver(false);
    if (!canBulk) {
      toast.error("You don't have permission to upload");
      return;
    }
    const files = Array.from(e.dataTransfer.files);
    uploadFiles(files);
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative rounded-2xl ${over ? "outline outline-2 outline-dashed outline-emerald-500 outline-offset-2" : ""}`}
    >
      {over && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-emerald-500/10">
          <div className="flex items-center gap-2 rounded-md bg-card px-4 py-2 text-sm font-medium shadow-sm">
            <UploadCloud className="h-4 w-4 text-emerald-600" />
            Drop files to upload{folderId ? "" : " to All documents"}
          </div>
        </div>
      )}
      {children}
      {statuses.length > 0 && (
        <div className="fixed bottom-4 right-4 z-30 w-72 rounded-lg border bg-card p-3 shadow-lg">
          <div className="mb-2 flex items-center gap-2 text-sm font-medium">
            {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Uploading {statuses.filter((s) => s.state !== "pending").length} of {statuses.length}…
          </div>
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
            {statuses.map((s) => (
              <li key={s.name} className="flex items-center gap-1.5 truncate">
                {s.state === "ok" && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
                {s.state === "error" && <XCircle className="h-3 w-3 text-destructive" />}
                {s.state === "pending" && <Loader2 className="h-3 w-3 animate-spin" />}
                <span className="truncate">{s.name}</span>
                {s.error && <span className="text-destructive truncate">· {s.error}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
