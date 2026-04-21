import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { countMaterials } from "@/lib/db/queries/materials";
import { countLabor } from "@/lib/db/queries/labor";
import { listLeads } from "@/lib/db/queries/leads";
import { listQuotes } from "@/lib/db/queries/quotes";

export default async function DashboardLanding() {
  const session = await getDevSession();
  if (!session) redirect("/login");

  const [mats, labor, leadsPage, quotes] = await Promise.all([
    countMaterials(session.firmId),
    countLabor(session.firmId),
    listLeads({ firmId: session.firmId }),
    listQuotes(session.firmId),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Welcome, {session.name}</h1>
        <p className="text-sm text-muted-foreground">{session.firmName} — Phase 1 workspace</p>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Card title="Materials" count={mats} href="/dashboard/library" />
        <Card title="Labor rates" count={labor} href="/dashboard/library?tab=labor" />
        <Card title="Leads" count={leadsPage.rows.length} href="/dashboard/leads" />
        <Card title="Quotes" count={quotes.length} href="/dashboard/quotes" />
      </div>
    </div>
  );
}

function Card({ title, count, href }: { title: string; count: number; href: string }) {
  return (
    <a href={href} className="block rounded-lg border bg-card p-5 shadow-sm hover:border-foreground/20">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="mt-2 text-3xl font-semibold">{count}</div>
    </a>
  );
}
