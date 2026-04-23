import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { centsToSgd } from "@/lib/utils";

/**
 * Compact linked-entities block. Used in the Overview tab of 360°
 * detail pages (client / vendor / project). Each row: label + count
 * + optional money aggregate + link.
 *
 * Pure presentational — the caller builds the rows from already-loaded
 * query results.
 */

export type LinkedRow = {
  label: string;
  count: number;
  totalCents?: number;
  subCounts?: { label: string; count: number }[];
  href: string;
};

export function LinkedEntitiesPanel({ rows }: { rows: LinkedRow[] }) {
  if (rows.length === 0) return null;
  return (
    <ul className="divide-y">
      {rows.map((r) => (
        <li key={r.href}>
          <Link
            href={r.href as never}
            className="group flex items-center justify-between gap-3 px-1 py-3 transition-colors hover:bg-muted/50"
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{r.label}</div>
              {r.subCounts && r.subCounts.length > 0 && (
                <div className="mt-0.5 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                  {r.subCounts.filter((s) => s.count > 0).map((s) => (
                    <span key={s.label} className="tabular-nums">{s.count} {s.label}</span>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 text-sm">
              <span className="font-serif tabular-nums">{r.count}</span>
              {typeof r.totalCents === "number" && r.totalCents > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums">· {centsToSgd(r.totalCents)}</span>
              )}
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
