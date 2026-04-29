"use client";

import Link from "next/link";
import { FileText, Image as ImageIcon, FileSpreadsheet, File as FileIcon } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { docLabel, isImageMime, isPdfMime, type DocCardRow } from "../_shared/types";

function iconFor(mime: string | null): React.ComponentType<{ className?: string }> {
  if (isImageMime(mime)) return ImageIcon;
  if (isPdfMime(mime)) return FileText;
  if ((mime ?? "").includes("spreadsheet") || (mime ?? "").includes("excel")) return FileSpreadsheet;
  return FileIcon;
}

export function DocumentCard({
  row, selected, onToggle,
}: {
  row: DocCardRow;
  selected: boolean;
  onToggle: (id: string) => void;
}) {
  const Icon = iconFor(row.mimeType);
  const label = docLabel(row);
  const sizeKb = row.sizeBytes ? (row.sizeBytes / 1024).toFixed(1) : null;
  const thumbUrl = row.thumbnailUrl
    ? `/api/documents/download?path=${encodeURIComponent(row.thumbnailUrl)}`
    : null;
  return (
    <div
      className={`group relative flex flex-col gap-2 rounded-xl border bg-card p-3 shadow-sm transition hover:shadow-md ${
        selected ? "ring-2 ring-primary" : ""
      }`}
    >
      <div className="absolute left-2 top-2 z-10 opacity-0 transition group-hover:opacity-100 data-[checked=true]:opacity-100" data-checked={selected}>
        <Checkbox
          checked={selected}
          onCheckedChange={() => onToggle(row.id)}
          aria-label={`Select ${label}`}
        />
      </div>
      <Link
        href={`/dashboard/documents/${row.id}` as never}
        className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-md border bg-muted/50"
      >
        {thumbUrl ? (
          <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <Icon className="h-10 w-10 text-muted-foreground" />
        )}
      </Link>
      <div className="min-w-0 space-y-0.5">
        <Link
          href={`/dashboard/documents/${row.id}` as never}
          className="block truncate text-sm font-medium hover:underline"
          title={label}
        >
          {label}
        </Link>
        <div className="truncate text-[11px] text-muted-foreground">
          {row.routingStatus}
          {sizeKb ? ` · ${sizeKb} KB` : ""}
        </div>
      </div>
    </div>
  );
}
