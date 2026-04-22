import { Skeleton } from "@/components/ui/skeleton";

/**
 * Generic N-column × R-row skeleton table for Suspense loading.tsx files.
 * Keeps the layout stable so the user sees table-shaped loading instead of
 * a blank frame + content-shift when data arrives.
 */
export function SkeletonRows({
  columns = 6,
  rows = 8,
  columnWidths,
}: {
  columns?: number;
  rows?: number;
  /** Tailwind width classes per column, e.g. ["w-24", "w-full", "w-16"]. */
  columnWidths?: string[];
}) {
  const widths = columnWidths ?? Array(columns).fill("w-full");
  return (
    <div className="space-y-3">
      <div className="flex gap-3 border-b pb-2">
        {widths.slice(0, columns).map((w, i) => (
          <Skeleton key={i} className={`h-4 ${w}`} />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div key={rowIdx} className="flex gap-3 py-1">
          {widths.slice(0, columns).map((w, colIdx) => (
            <Skeleton key={colIdx} className={`h-5 ${w}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Page-header skeleton matching the pattern used across list pages:
 * a title block on the left and a primary action button on the right.
 */
export function SkeletonHeader() {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-60" />
      </div>
      <Skeleton className="h-9 w-36" />
    </div>
  );
}
