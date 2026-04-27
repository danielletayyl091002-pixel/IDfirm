import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { PERMIT_STATUS_LABELS, PERMIT_TYPE_LABELS } from "@/lib/permits/transitions";
import type { PermitRow } from "@/lib/db/queries/permits";

export function PermitsSection({ rows }: { rows: PermitRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section id="permits" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader
          title="Permits needing attention"
          subtitle={`${rows.length} expiring soon, rejected, or overdue`}
        />
        <ContentCardBody>
          <ul className="space-y-2">
            {rows.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 rounded-md border bg-background p-3 text-sm">
                <div className="min-w-0">
                  <Link href={`/dashboard/permits/${p.id}` as never} className="font-medium hover:underline">
                    {PERMIT_TYPE_LABELS[p.permitType]}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {p.projectName ?? "Project"} · {PERMIT_STATUS_LABELS[p.status]}
                    {p.expiryDate && ` · expires ${p.expiryDate}`}
                  </div>
                </div>
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
              </li>
            ))}
          </ul>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}
