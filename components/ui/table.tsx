import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Slice multi-role-audit (M3): give the inner table `min-w-[640px]` so it
 * stays readable on narrow viewports — the wrapper's overflow-x-auto then
 * kicks in horizontal scroll instead of cramming columns. Captions of
 * "horizontally scrollable" are signaled via the wrapper class
 * `[&::-webkit-scrollbar]:h-1` so users see the scroll affordance.
 */
export const Table = React.forwardRef<HTMLTableElement, React.HTMLAttributes<HTMLTableElement>>(
  ({ className, ...props }, ref) => (
    <div className="relative w-full overflow-x-auto">
      <table ref={ref} className={cn("w-full min-w-[640px] caption-bottom text-sm", className)} {...props} />
    </div>
  )
);
Table.displayName = "Table";

export const TableHeader = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => <thead ref={ref} className={cn("[&_tr]:border-b [&_tr]:border-border/40", className)} {...props} />
);
TableHeader.displayName = "TableHeader";

export const TableBody = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => <tbody ref={ref} className={cn("[&_tr:last-child]:border-0", className)} {...props} />
);
TableBody.displayName = "TableBody";

/**
 * UI polish-1: every row is a `group` so action cells can opacity-toggle on hover.
 * Selected rows get an emerald accent left-border + subtle tint.
 */
export const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr
      ref={ref}
      className={cn(
        "group border-b border-border/40 transition-colors duration-100 hover:bg-muted/40 data-[state=selected]:bg-emerald-600/8 data-[state=selected]:border-l-2 data-[state=selected]:border-emerald-600",
        className,
      )}
      {...props}
    />
  )
);
TableRow.displayName = "TableRow";

/**
 * UI polish-1: uppercase muted headers — text-xs font-medium uppercase tracking-wide.
 */
export const TableHead = React.forwardRef<HTMLTableCellElement, React.ThHTMLAttributes<HTMLTableCellElement>>(
  ({ className, ...props }, ref) => (
    <th
      ref={ref}
      className={cn(
        "h-10 px-2 text-left align-middle text-xs font-medium uppercase tracking-wide text-muted-foreground [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  )
);
TableHead.displayName = "TableHead";

/**
 * UI polish-1: vertical spacing py-3 on rows for breathing room.
 */
export const TableCell = React.forwardRef<HTMLTableCellElement, React.TdHTMLAttributes<HTMLTableCellElement>>(
  ({ className, ...props }, ref) => (
    <td
      ref={ref}
      className={cn("px-2 py-3 align-middle [&:has([role=checkbox])]:pr-0", className)}
      {...props}
    />
  )
);
TableCell.displayName = "TableCell";
