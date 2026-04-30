import Link from "next/link";
import { Wrench, Sparkles } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";

type Data = {
  visitsThisWeek: { count: number; items: Array<{ id: string; clientId: string; clientName: string | null; scheduledDate: string; serviceType: string }> };
  upsellsPastDue: { count: number };
};

export function MaintenanceUpsellSection({ data }: { data: Data }) {
  const total = data.visitsThisWeek.count + data.upsellsPastDue.count;
  if (total === 0) return null;
  return (
    <section id="maintenance-upsell" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <Wrench className="h-4 w-4" /> Maintenance & upsell
            </span>
          }
          subtitle={`${data.visitsThisWeek.count} visit${data.visitsThisWeek.count === 1 ? "" : "s"} this week · ${data.upsellsPastDue.count} stale opportunit${data.upsellsPastDue.count === 1 ? "y" : "ies"}`}
        />
        <ContentCardBody>
          {data.visitsThisWeek.items.length === 0 ? (
            <p className="text-xs text-muted-foreground">No maintenance visits scheduled this week.</p>
          ) : (
            <ul className="space-y-1">
              {data.visitsThisWeek.items.slice(0, 5).map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-2 text-sm">
                  <Link href={`/dashboard/clients/${v.clientId}?tab=maintenance` as never} className="text-primary hover:underline">
                    {v.clientName ?? "—"}
                  </Link>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {v.scheduledDate} · <span className="capitalize">{v.serviceType.replace(/_/g, " ")}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {data.upsellsPastDue.count > 0 && (
            <div className="mt-3 border-t pt-3">
              <Link href="/dashboard/clients-pipeline" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <Sparkles className="h-3 w-3" />
                {data.upsellsPastDue.count} upsell opportunit{data.upsellsPastDue.count === 1 ? "y" : "ies"} idle &gt; 14 days — chase →
              </Link>
            </div>
          )}
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}
