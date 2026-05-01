import * as React from "react";
import { cn } from "@/lib/utils";
import { statusTone, type StatusTone } from "@/lib/ui/status-tone";

/**
 * Generic status pill — UI polish-1.
 *
 * Domain pill components (permits / subcontractors / disputes / safety /
 * clients-tier) wrap this and supply the tone mapping for their own statuses.
 * Sizing/shape is consistent across the app.
 */
export function StatusPill({
  tone,
  label,
  className,
  uppercase = false,
}: {
  tone: StatusTone;
  label: React.ReactNode;
  className?: string;
  /** When true, render in small uppercase letters with wider tracking — used by tier pills. */
  uppercase?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs",
        uppercase && "text-[10px] font-semibold uppercase tracking-wider",
        statusTone(tone),
        className,
      )}
    >
      {label}
    </span>
  );
}
