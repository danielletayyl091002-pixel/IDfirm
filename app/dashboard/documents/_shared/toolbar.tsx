"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Search, LayoutGrid, List as ListIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UploadButton } from "../_upload/upload-button";

export function DocumentsToolbar({
  initialSearch, sourceType, projectId, folderId, view, projects, canManageFolders,
}: {
  initialSearch: string;
  sourceType: string;
  projectId: string;
  folderId: string | null;
  view: "grid" | "list";
  projects: { id: string; name: string }[];
  canManageFolders: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = React.useState(initialSearch);

  function setParam(key: string, value: string | null) {
    const params = new URLSearchParams(sp);
    if (value && value.length > 0) params.set(key, value);
    else params.delete(key);
    router.replace(`${pathname}?${params.toString()}` as never, { scroll: false });
  }

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setParam("q", q.trim() || null);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 shadow-sm">
      <form onSubmit={submitSearch} className="relative flex-1 min-w-[200px]">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search documents…"
          className="pl-8"
        />
      </form>
      <select
        value={sourceType}
        onChange={(e) => setParam("source_type", e.target.value || null)}
        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
        aria-label="Source channel filter"
      >
        <option value="">All sources</option>
        <option value="upload">Upload</option>
        <option value="email">Email</option>
        <option value="whatsapp">WhatsApp</option>
      </select>
      <select
        value={projectId}
        onChange={(e) => setParam("project_id", e.target.value || null)}
        className="h-9 rounded-md border border-input bg-background px-2 text-sm max-w-[200px]"
        aria-label="Project filter"
      >
        <option value="">All projects</option>
        {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <div className="inline-flex rounded-md border bg-background">
        <Button
          type="button"
          variant={view === "grid" ? "default" : "ghost"}
          size="sm"
          onClick={() => setParam("view", "grid")}
          aria-pressed={view === "grid"}
          aria-label="Grid view"
        >
          <LayoutGrid className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant={view === "list" ? "default" : "ghost"}
          size="sm"
          onClick={() => setParam("view", "list")}
          aria-pressed={view === "list"}
          aria-label="List view"
        >
          <ListIcon className="h-4 w-4" />
        </Button>
      </div>
      <UploadButton folderId={folderId === "root" ? null : folderId} projectId={projectId || null} canBulk={canManageFolders} />
    </div>
  );
}
