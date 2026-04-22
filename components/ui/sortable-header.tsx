"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type SortDir = "asc" | "desc";

/**
 * Parse ?sort=field:asc → { field, dir }. Null if absent or malformed.
 */
export function parseSort(raw: string | undefined | null, allowed: readonly string[]): { field: string; dir: SortDir } | null {
  if (!raw) return null;
  const [field, dir] = raw.split(":");
  if (!field || !allowed.includes(field)) return null;
  const d: SortDir = dir === "desc" ? "desc" : "asc";
  return { field, dir: d };
}

/**
 * Clickable <TableHead> cell. Toggles sort: no-sort → asc → desc → no-sort.
 * Syncs to URL `?sort=field:asc` and preserves other query params.
 */
export function SortableHeader({
  field,
  label,
  className,
  align = "left",
}: {
  field: string;
  label: React.ReactNode;
  className?: string;
  align?: "left" | "right";
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const pathname = usePathname();
  const current = sp.get("sort");
  const [curField, curDir] = (current ?? "").split(":") as [string, SortDir | undefined];
  const active = curField === field;
  const Icon = !active ? ArrowUpDown : curDir === "desc" ? ArrowDown : ArrowUp;

  function onClick() {
    const params = new URLSearchParams(sp);
    params.delete("cursor");
    if (!active) params.set("sort", `${field}:asc`);
    else if (curDir === "asc") params.set("sort", `${field}:desc`);
    else params.delete("sort");
    router.push(`${pathname}?${params.toString()}` as never);
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        align === "right" && "flex-row-reverse",
        className,
      )}
      aria-label={`Sort by ${typeof label === "string" ? label : field}`}
    >
      <span>{label}</span>
      <Icon className={cn("h-3.5 w-3.5", active && "text-foreground")} />
    </button>
  );
}
