import { redirect } from "next/navigation";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { listPaymentRuns } from "@/lib/db/queries/payment-runs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";

export default async function PRPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await listPaymentRuns(s.firmId);
  return (
    <div>
      <PageHeader
        title="Payment runs"
        subtitle="Scheduled batches of approved invoices."
        actions={<Link href="/dashboard/procurement/payment-runs/new"><Button>New run</Button></Link>}
      />
      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={CalendarClock}
            title="No payment runs yet"
            description="Group approved invoices into a run to schedule and execute payments in batch."
            cta={<Link href="/dashboard/procurement/payment-runs/new"><Button>New run</Button></Link>}
          />
        </ContentCard>
      ) : (
        <ContentCard>
          <Table>
            <TableHeader><TableRow><TableHead>Scheduled</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><Link href={`/dashboard/procurement/payment-runs/${r.id}`} className="font-medium text-primary underline-offset-2 hover:underline">{new Date(r.scheduledFor).toLocaleDateString()}</Link></TableCell>
                  <TableCell>{r.status}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{centsToSgd(r.totalCents)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ContentCard>
      )}
    </div>
  );
}
