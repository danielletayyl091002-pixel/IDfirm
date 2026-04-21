import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listPaymentRuns } from "@/lib/db/queries/payment-runs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";

export default async function PRPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const rows = await listPaymentRuns(s.firmId);
  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Payment runs</h1>
      <div className="rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>Scheduled</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={3} className="py-10 text-center text-sm text-muted-foreground">No runs yet.</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{new Date(r.scheduledFor).toLocaleDateString()}</TableCell>
                <TableCell>{r.status}</TableCell>
                <TableCell className="text-right font-mono">{centsToSgd(r.totalCents)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
