import { redirect } from "next/navigation";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { listPaymentRuns } from "@/lib/db/queries/payment-runs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { centsToSgd } from "@/lib/utils";

export default async function PRPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await listPaymentRuns(s.firmId);
  return (
    <div>
      <div className="mb-4 flex items-end justify-between"><h1 className="text-2xl font-semibold">Payment runs</h1><Link href="/dashboard/procurement/payment-runs/new" className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">New run</Link></div>
      {rows.length === 0 ? (
        <div className="rounded-md border">
          <EmptyState
            icon={CalendarClock}
            title="No payment runs yet"
            description="Group approved invoices into a run to schedule and execute payments in batch."
            cta={<Link href="/dashboard/procurement/payment-runs/new"><Button>New run</Button></Link>}
          />
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>Scheduled</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><Link href={`/dashboard/procurement/payment-runs/${r.id}`} className="underline">{new Date(r.scheduledFor).toLocaleDateString()}</Link></TableCell>
                  <TableCell>{r.status}</TableCell>
                  <TableCell className="text-right font-mono">{centsToSgd(r.totalCents)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
