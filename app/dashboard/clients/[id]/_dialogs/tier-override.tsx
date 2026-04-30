"use client";

import * as React from "react";
import { Switch } from "@/components/ui/switch";
import { updateClientTierAction, refreshClientMetricsAction } from "@/app/dashboard/clients/actions";
import { toast } from "@/components/ui/sonner";

const TIERS = ["vip", "standard", "one_off", "prospect"] as const;
type Tier = typeof TIERS[number];

export function TierOverrideToggle({
  clientId, tier, tierOverride,
}: { clientId: string; tier: Tier; tierOverride: boolean }) {
  const [pending, startTransition] = React.useTransition();
  const [localOverride, setLocalOverride] = React.useState(tierOverride);
  const [localTier, setLocalTier] = React.useState<Tier>(tier);

  function onToggle(next: boolean) {
    startTransition(async () => {
      if (next) {
        const r = await updateClientTierAction(clientId, localTier, true);
        if ("ok" in r && r.ok) {
          setLocalOverride(true);
          toast.success("Tier override enabled");
        } else {
          toast.error("error" in r ? (r.message ?? r.error) : "Could not toggle tier override");
        }
      } else {
        const r1 = await updateClientTierAction(clientId, localTier, false);
        if (!("ok" in r1) || !r1.ok) {
          toast.error("Could not clear override");
          return;
        }
        const r2 = await refreshClientMetricsAction(clientId);
        if ("ok" in r2 && r2.ok && "tier" in r2) {
          setLocalOverride(false);
          setLocalTier(r2.tier as Tier);
          toast.success(`Override cleared. Auto-tier = ${r2.tier}`);
        } else {
          setLocalOverride(false);
          toast.success("Override cleared");
        }
      }
    });
  }

  function onTierChange(next: Tier) {
    setLocalTier(next);
    if (!localOverride) return;
    startTransition(async () => {
      const r = await updateClientTierAction(clientId, next, true);
      if ("ok" in r && r.ok) toast.success(`Tier set to ${next}`);
      else toast.error("Could not update tier");
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium">Manual override</div>
          <div className="text-xs text-muted-foreground">
            When enabled, the auto-tier rules won't recalculate this client's tier.
          </div>
        </div>
        <Switch checked={localOverride} disabled={pending} onCheckedChange={onToggle} aria-label="Toggle manual tier override" />
      </div>
      {localOverride && (
        <div>
          <label className="block text-xs font-medium uppercase tracking-wider text-muted-foreground">Tier</label>
          <select
            className="mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm"
            value={localTier}
            disabled={pending}
            onChange={(e) => onTierChange(e.target.value as Tier)}
          >
            {TIERS.map((t) => (<option key={t} value={t}>{t}</option>))}
          </select>
        </div>
      )}
    </div>
  );
}
