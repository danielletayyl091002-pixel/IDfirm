export function SeverityPill({ severity }: { severity: string }) {
  const tone =
    severity === "critical" ? "bg-destructive/15 text-destructive" :
    severity === "major" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
    severity === "minor" ? "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400" :
    "bg-muted text-muted-foreground";
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${tone}`}>
      {severity}
    </span>
  );
}

export function DefectStatusPill({ status }: { status: string }) {
  const tone =
    status === "closed" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" :
    status === "fixed" ? "bg-primary/15 text-primary" :
    status === "fix_scheduled" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
    status === "disputed" ? "bg-destructive/15 text-destructive" :
    "bg-muted text-muted-foreground";
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${tone}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}
