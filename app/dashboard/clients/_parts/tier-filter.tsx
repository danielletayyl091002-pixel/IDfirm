import Link from "next/link";
import { Sparkles } from "lucide-react";

export function FilterLink({ label, active, href, icon }: { label: string; active: boolean; href: string; icon?: "sparkle" }) {
  return (
    <Link
      href={href as never}
      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors ${
        active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon === "sparkle" && <Sparkles className="h-3 w-3" />}
      {label}
    </Link>
  );
}

const TIERS: Array<{ key: string; label: string }> = [
  { key: "", label: "All tiers" },
  { key: "vip", label: "VIP" },
  { key: "standard", label: "Standard" },
  { key: "one_off", label: "One-off" },
  { key: "prospect", label: "Prospect" },
];

const SORTS: Array<{ key: string; label: string }> = [
  { key: "tier", label: "VIP first" },
  { key: "lifetime", label: "Lifetime value" },
];

function buildHref(base: string, params: Record<string, string | undefined>): string {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) usp.set(k, v);
  }
  const qs = usp.toString();
  return qs ? `${base}?${qs}` : base;
}

export function TierFilter({
  current, search, hasActive, upsell, sort,
}: {
  current?: string;
  search?: string;
  hasActive?: string;
  upsell?: string;
  sort?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {TIERS.map((t) => {
        const active = (current ?? "") === t.key;
        const href = buildHref("/dashboard/clients", {
          q: search,
          has_active: hasActive,
          upsell,
          sort,
          tier: t.key || undefined,
        });
        return (
          <Link
            key={t.key || "all"}
            href={href as never}
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs transition-colors ${
              active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}

export function SortToggle({
  current, search, hasActive, upsell, tier,
}: {
  current?: string;
  search?: string;
  hasActive?: string;
  upsell?: string;
  tier?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="text-[11px] uppercase tracking-wider text-muted-foreground">sort</span>
      {SORTS.map((s) => {
        const active = (current ?? "tier") === s.key;
        const href = buildHref("/dashboard/clients", {
          q: search,
          has_active: hasActive,
          upsell,
          tier,
          sort: s.key,
        });
        return (
          <Link
            key={s.key}
            href={href as never}
            className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
              active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {s.label}
          </Link>
        );
      })}
    </div>
  );
}
