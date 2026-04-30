/**
 * Minimal tier badge — slice 3H-A.2.
 * Lives in `_parts/` to avoid page.tsx-export rule (audit check 10).
 */
export function TierPill({ tier }: { tier: string }) {
  const tone = tier === "vip" ? "bg-accent/30 text-accent-foreground" :
    tier === "standard" ? "bg-primary/15 text-primary" :
    tier === "one_off" ? "bg-muted text-muted-foreground" :
    "bg-blue-500/15 text-blue-700 dark:text-blue-300";
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${tone}`}>
      {tier}
    </span>
  );
}
