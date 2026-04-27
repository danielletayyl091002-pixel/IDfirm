import Link from "next/link";
import { Scale, Clock, AlertTriangle } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import type { DisputeAttentionRow } from "@/lib/db/queries/disputes-attention";

export type DisputesAttentionData = {
  recentlyRaised: DisputeAttentionRow[];
  slowResponses: DisputeAttentionRow[];
  escalated: DisputeAttentionRow[];
};

export function DisputesAttentionSection({ data }: { data: DisputesAttentionData }) {
  const total = data.recentlyRaised.length + data.slowResponses.length + data.escalated.length;
  if (total === 0) return null;

  return (
    <section id="disputes" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader
          title="Disputes attention"
          subtitle={`${total} item${total === 1 ? "" : "s"} need follow-up`}
        />
        <ContentCardBody>
          <div className="space-y-4">
            {data.recentlyRaised.length > 0 && (
              <Group icon={Scale} title="Raised in the last 7 days">
                <List rows={data.recentlyRaised} />
              </Group>
            )}
            {data.slowResponses.length > 0 && (
              <Group icon={Clock} title="No response after 14+ days">
                <List rows={data.slowResponses} />
              </Group>
            )}
            {data.escalated.length > 0 && (
              <Group icon={AlertTriangle} title="Escalated to CaseTrust">
                <List rows={data.escalated} tone="text-destructive" />
              </Group>
            )}
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

function Group({
  icon: Icon, title, children,
}: { icon: typeof Scale; title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3 w-3" /> {title}
      </div>
      {children}
    </div>
  );
}

function List({ rows, tone }: { rows: DisputeAttentionRow[]; tone?: string }) {
  return (
    <ul className="space-y-1.5">
      {rows.slice(0, 5).map((d) => (
        <li key={d.id} className="flex items-center justify-between gap-3 rounded-md border bg-background p-2 text-sm">
          <Link href={`/dashboard/disputes/${d.id}`} className={`font-medium hover:underline ${tone ?? ""}`}>
            {d.title}
          </Link>
          <span className="text-xs text-muted-foreground">
            {d.projectName ?? "Project"} · {d.status.replace(/_/g, " ")}
          </span>
        </li>
      ))}
    </ul>
  );
}
