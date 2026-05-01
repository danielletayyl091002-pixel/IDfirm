/**
 * Tier badge — slice 3H-A.2; centralized via UI polish-1.
 * Lives in `_parts/` to avoid page.tsx-export rule (audit check 10).
 */
import { StatusPill as UiStatusPill } from "@/components/ui/status-pill";
import type { StatusTone } from "@/lib/ui/status-tone";

function toneFor(tier: string): StatusTone {
  if (tier === "vip") return "vip";
  if (tier === "standard") return "success";
  if (tier === "one_off") return "muted";
  return "info";
}

export function TierPill({ tier }: { tier: string }) {
  return <UiStatusPill tone={toneFor(tier)} label={tier} uppercase />;
}
