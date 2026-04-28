export function RoleBadge({ role }: { role: string }) {
  const cls = ({
    owner:              "bg-primary text-primary-foreground",
    senior_designer:    "bg-primary/20 text-primary",
    designer:           "bg-muted text-foreground",
    admin:              "bg-accent/25 text-accent-foreground",
    draftsperson:       "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    site_supervisor:    "bg-purple-500/15 text-purple-700 dark:text-purple-300",
    contractor_external:"bg-amber-500/20 text-amber-900 dark:text-amber-200",
  } as Record<string, string>)[role] ?? "bg-muted text-muted-foreground";
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${cls}`}>{role.replace("_", " ")}</span>;
}
