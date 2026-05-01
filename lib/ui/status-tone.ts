/**
 * Centralized status pill color language — UI polish-1.
 *
 * Usage: domain pill components (e.g. permits, subcontractors, disputes,
 * safety, clients-tier) thin-wrap <StatusPill tone={statusToneOf(domainStatus)} />.
 * The mapping table is the single source of truth for "approved looks like X".
 */
export type StatusTone =
  | "vip"          // gold / accent
  | "success"      // emerald — approved / completed / paid / valid / active
  | "pending"      // amber — draft / under_review / scheduled / in_progress
  | "warning"      // orange — expiring / due_soon
  | "destructive"  // red — rejected / blocked / overdue / expired / cancelled
  | "info"         // blue — submitted / informational
  | "muted";       // grey — closed / inactive / not_applicable

/**
 * Returns a tailwind class string of the form `bg-<x>/15 text-<x>` (or `text-<x>-<700>`
 * for amber/orange). Both light and dark mode handled via the existing semantic tokens.
 */
export function statusTone(tone: StatusTone): string {
  switch (tone) {
    case "vip":
      return "bg-accent/30 text-accent-foreground";
    case "success":
      return "bg-success/15 text-success";
    case "pending":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400";
    case "warning":
      return "bg-orange-500/15 text-orange-700 dark:text-orange-400";
    case "destructive":
      return "bg-destructive/15 text-destructive";
    case "info":
      return "bg-blue-500/15 text-blue-600 dark:text-blue-400";
    case "muted":
    default:
      return "bg-muted text-muted-foreground";
  }
}
