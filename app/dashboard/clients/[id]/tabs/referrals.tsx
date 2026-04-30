import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Users2 } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import type { ReferralChainNode } from "@/lib/clients/referrals";
import { TierPill } from "../../_parts/tier-pill";

type Credit = {
  introducingClientId: string;
  referredClientId: string;
  referredProjectCount: number;
  referredLifetimeValueCents: number;
};

export function ReferralsTab({
  chain, referredClients, credits,
}: {
  chain: ReferralChainNode[];
  referredClients: Array<{ id: string; name: string; tier: string }>;
  credits: Credit[];
}) {
  // chain[0] is this client — show ancestors only.
  const ancestors = chain.slice(1);
  const totalReferredRevenueCents = credits.reduce((sum, c) => sum + c.referredLifetimeValueCents, 0);
  const creditByReferred = new Map<string, Credit>(credits.map((c) => [c.referredClientId, c]));

  return (
    <div className="space-y-6">
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <ArrowUpRight className="h-4 w-4 text-blue-600 dark:text-blue-400" /> Who referred this client
            </span>
          }
          subtitle={ancestors.length === 0 ? "Direct (no referrer recorded)" : `${ancestors.length} ancestor${ancestors.length === 1 ? "" : "s"}`}
        />
        <ContentCardBody>
          {ancestors.length === 0 ? (
            <p className="text-sm text-muted-foreground">This client came in directly.</p>
          ) : (
            <ol className="space-y-2">
              {ancestors.map((node, i) => (
                <li key={node.clientId} className="flex items-center gap-2 text-sm">
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">{"→".repeat(i + 1)}</span>
                  <Link href={`/dashboard/clients/${node.clientId}` as never} className="text-primary hover:underline">{node.name}</Link>
                </li>
              ))}
            </ol>
          )}
        </ContentCardBody>
      </ContentCard>

      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <ArrowDownRight className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Who this client referred
            </span>
          }
          subtitle={`${referredClients.length} client${referredClients.length === 1 ? "" : "s"} · ${centsToSgd(totalReferredRevenueCents)} attributed revenue`}
        />
        <ContentCardBody>
          {referredClients.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <Users2 className="mr-1 inline h-3.5 w-3.5" />
              No referrals from this client yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {referredClients.map((c) => {
                const credit = creditByReferred.get(c.id);
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-3">
                    <div className="flex items-center gap-2">
                      <Link href={`/dashboard/clients/${c.id}` as never} className="font-medium text-primary hover:underline">{c.name}</Link>
                      <TierPill tier={c.tier} />
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="tabular-nums">
                        {credit ? `${credit.referredProjectCount} project${credit.referredProjectCount === 1 ? "" : "s"}` : "—"}
                      </span>
                      <span className="font-mono tabular-nums">
                        {credit ? centsToSgd(credit.referredLifetimeValueCents) : "—"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </ContentCardBody>
      </ContentCard>
    </div>
  );
}
