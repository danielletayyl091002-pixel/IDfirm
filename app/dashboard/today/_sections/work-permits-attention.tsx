import Link from "next/link";
import { ShieldAlert, AlertTriangle } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import type { WorkPermitRow } from "@/lib/db/queries/work-permits";

export type WorkPermitsAttentionData = {
  expiring: WorkPermitRow[];
  expired: WorkPermitRow[];
};

export function WorkPermitsAttentionSection({ data }: { data: WorkPermitsAttentionData }) {
  const total = data.expiring.length + data.expired.length;
  if (total === 0) return null;

  return (
    <section id="work-permits" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader
          title="Work permits attention"
          subtitle={`${total} permit${total === 1 ? "" : "s"} need attention`}
        />
        <ContentCardBody>
          <div className="space-y-4">
            {data.expired.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-destructive">
                  <AlertTriangle className="h-3 w-3" /> Expired ({data.expired.length})
                </div>
                <List rows={data.expired} tone="text-destructive" />
              </div>
            )}
            {data.expiring.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  <ShieldAlert className="h-3 w-3" /> Expiring within 30 days ({data.expiring.length})
                </div>
                <List rows={data.expiring} />
              </div>
            )}
          </div>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}

function List({ rows, tone }: { rows: WorkPermitRow[]; tone?: string }) {
  return (
    <ul className="space-y-1.5">
      {rows.slice(0, 8).map((w) => (
        <li key={w.workerId} className="flex items-center justify-between gap-3 rounded-md border bg-background p-2 text-sm">
          <Link
            href={`/dashboard/subcontractors/${w.subcontractorId}`}
            className={`font-medium hover:underline ${tone ?? ""}`}
          >
            {w.workerName}
          </Link>
          <span className="text-xs text-muted-foreground tabular-nums">
            {w.subcontractorName ?? "Subcontractor"} · {w.workPermitExpiryDate ?? "—"}
          </span>
        </li>
      ))}
    </ul>
  );
}
