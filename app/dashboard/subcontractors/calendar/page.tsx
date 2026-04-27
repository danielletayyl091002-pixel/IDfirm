import Link from "next/link";
import { redirect } from "next/navigation";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { getCalendar } from "@/lib/db/queries/subcontractor-availability";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Calendar } from "lucide-react";
import type { Trade } from "@/lib/db/schema";

const TRADES: Trade[] = [
  "carpentry","tiling","painting","electrical","plumbing",
  "ceiling_partition","glasswork","aircon_mep","general","specialist",
];

export const dynamic = "force-dynamic";

export default async function SubcontractorCalendarPage({
  searchParams,
}: { searchParams: Promise<{ trade?: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "SUBCONTRACTOR_VIEW")) redirect("/dashboard");

  const sp = await searchParams;
  const trade = TRADES.includes(sp.trade as Trade) ? sp.trade as Trade : undefined;

  const today = new Date();
  const fromDate = today.toISOString().slice(0, 10);
  const toDate = new Date(today.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
  const calendar = await getCalendar(s.firmId, fromDate, toDate, trade);

  // Build a 30-day window of date strings.
  const days: string[] = [];
  for (let i = 0; i < 30; i++) {
    days.push(new Date(today.getTime() + i * 86_400_000).toISOString().slice(0, 10));
  }

  function classifyDay(entries: Array<{ startDate: string; endDate: string; kind: string }>, day: string): string {
    const matches = entries.filter((e) => e.startDate <= day && e.endDate >= day);
    if (matches.some((m) => m.kind === "blackout")) return "bg-destructive/40";
    if (matches.some((m) => m.kind === "booked")) return "bg-blue-500/40";
    if (matches.some((m) => m.kind === "available")) return "bg-success/30";
    return "bg-muted/30";
  }

  return (
    <div>
      <Link href="/dashboard/subcontractors" className="mb-2 inline-block text-xs text-muted-foreground hover:text-foreground hover:underline">
        ← Back to subcontractors
      </Link>
      <PageHeader title="Subcontractor calendar" subtitle={`Next 30 days · ${calendar.length} sub${calendar.length === 1 ? "" : "s"}`} />

      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <Link href="/dashboard/subcontractors/calendar"
          className={`rounded-full border px-3 py-1 ${!trade ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}>
          All trades
        </Link>
        {TRADES.map((t) => (
          <Link key={t} href={`/dashboard/subcontractors/calendar?trade=${t}`}
            className={`rounded-full border px-3 py-1 ${trade === t ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}>
            {t.replace(/_/g, " ")}
          </Link>
        ))}
      </div>

      {calendar.length === 0 ? (
        <ContentCard>
          <EmptyState icon={Calendar} title="No subs match" description="Adjust trade filter." />
        </ContentCard>
      ) : (
        <ContentCard padded={false}>
          <ContentCardBody padded={false}>
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead className="sticky top-0 bg-background">
                  <tr>
                    <th className="sticky left-0 bg-background px-3 py-2 text-left font-medium">Subcontractor</th>
                    {days.map((d) => (
                      <th key={d} className="px-1 py-2 text-center text-[9px] font-normal text-muted-foreground">
                        {Number(d.slice(8, 10))}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {calendar.map((sub) => (
                    <tr key={sub.subId} className="border-t">
                      <td className="sticky left-0 bg-background px-3 py-1.5">
                        <Link href={`/dashboard/subcontractors/${sub.subId}`} className="text-primary hover:underline">{sub.subName}</Link>
                      </td>
                      {days.map((d) => (
                        <td key={d} className="p-0.5">
                          <div className={`h-5 w-5 rounded ${classifyDay(sub.entries, d)}`} title={d}></div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t p-3 text-xs text-muted-foreground">
              <span className="mr-3"><span className="mr-1 inline-block h-3 w-3 rounded bg-success/30 align-middle"></span>Available</span>
              <span className="mr-3"><span className="mr-1 inline-block h-3 w-3 rounded bg-blue-500/40 align-middle"></span>Booked</span>
              <span className="mr-3"><span className="mr-1 inline-block h-3 w-3 rounded bg-destructive/40 align-middle"></span>Blackout</span>
              <span><span className="mr-1 inline-block h-3 w-3 rounded bg-muted/30 align-middle"></span>No data</span>
            </div>
          </ContentCardBody>
        </ContentCard>
      )}
    </div>
  );
}
