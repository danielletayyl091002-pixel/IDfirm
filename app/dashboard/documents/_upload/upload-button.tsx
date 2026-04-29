"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { bulkUploadAction } from "../actions";

export function UploadButton({
  folderId, projectId, canBulk,
}: {
  folderId: string | null;
  projectId: string | null;
  canBulk: boolean;
}) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [pending, setPending] = React.useState(false);

  if (!canBulk) {
    // Fallback to the legacy single-upload form for non-folder-managers.
    return (
      <Link href="/dashboard/documents/upload">
        <Button size="sm">
          <UploadCloud className="mr-1.5 h-4 w-4" />Upload
        </Button>
      </Link>
    );
  }

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setPending(true);
    try {
      const fd = new FormData();
      for (const f of files) fd.append("file", f);
      if (folderId) fd.set("folderId", folderId);
      if (projectId) fd.set("projectId", projectId);
      const res = await bulkUploadAction(fd);
      if (res.ok) {
        toast.success(`Uploaded ${res.successes.length}/${files.length}`);
        router.refresh();
      } else toast.error("Upload failed", { description: res.error });
    } finally {
      setPending(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={onChange}
      />
      <Button
        type="button"
        size="sm"
        onClick={() => inputRef.current?.click()}
        disabled={pending}
      >
        {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-1.5 h-4 w-4" />}
        Upload
      </Button>
    </>
  );
}
