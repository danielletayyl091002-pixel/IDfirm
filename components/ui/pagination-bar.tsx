"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams, usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Cursor-based Previous / Next pagination bar.
 *
 * Model:
 * - `cursor` is the opaque cursor from the last row of the current page
 *   (typically `${createdAt}|${id}`). Server returns the NEXT cursor; caller
 *   passes it here as `nextCursor`.
 * - `prevCursor` is the cursor BEFORE the current page. Caller is responsible
 *   for tracking it (usually by stacking previous cursors in URL or by
 *   re-querying). For the common "one-page-back only" UX we fall back to the
 *   cursor-less route (first page) if no prevCursor is provided.
 *
 * Renders "Showing <rangeStart>–<rangeEnd> of <total>" when `total` is given,
 * otherwise just "<N> rows on this page".
 */
export function PaginationBar({
  rowsOnPage,
  total,
  nextCursor,
  hasPrev,
  pageSize = 50,
}: {
  rowsOnPage: number;
  total?: number;
  nextCursor: string | null;
  hasPrev: boolean;
  pageSize?: number;
}) {
  const sp = useSearchParams();
  const pathname = usePathname();

  function hrefFirstPage(): string {
    const p = new URLSearchParams(sp);
    p.delete("cursor");
    const qs = p.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  }
  function hrefNextPage(cursor: string): string {
    const p = new URLSearchParams(sp);
    p.set("cursor", cursor);
    return `${pathname}?${p.toString()}`;
  }

  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-muted-foreground">
        {typeof total === "number"
          ? `Showing ${rowsOnPage} of ${total}`
          : `${rowsOnPage} rows${rowsOnPage === pageSize ? ` (page size ${pageSize})` : ""}`}
      </span>
      <div className="flex items-center gap-2">
        {hasPrev ? (
          <Link href={hrefFirstPage() as never}>
            <Button variant="outline" size="sm"><ChevronLeft className="mr-1 h-4 w-4" />First page</Button>
          </Link>
        ) : (
          <Button variant="outline" size="sm" disabled><ChevronLeft className="mr-1 h-4 w-4" />First page</Button>
        )}
        {nextCursor ? (
          <Link href={hrefNextPage(nextCursor) as never}>
            <Button variant="outline" size="sm">Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
          </Link>
        ) : (
          <Button variant="outline" size="sm" disabled>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
        )}
      </div>
    </div>
  );
}
