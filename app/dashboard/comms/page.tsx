import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listComms } from "@/lib/db/queries/comms";
import { MessageSquare } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default async function CommsPage({ searchParams }: { searchParams: Promise<{ direction?: string; channel?: string; q?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const rows = await listComms(s.firmId, {
    direction: sp.direction === "inbound" || sp.direction === "outbound" ? sp.direction : undefined,
    channel: sp.channel,
    search: sp.q,
  });
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div><h1 className="text-2xl font-semibold">Comms</h1><p className="text-sm text-muted-foreground">{rows.length} messages</p></div>
        <Link href="/dashboard/comms/compose" className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">Compose</Link>
      </div>
      <form className="flex items-end gap-2">
        <label className="text-xs">Direction
          <select name="direction" defaultValue={sp.direction ?? ""} className="ml-2 rounded border px-2 py-1">
            <option value="">all</option><option value="inbound">inbound</option><option value="outbound">outbound</option>
          </select>
        </label>
        <label className="text-xs">Channel
          <select name="channel" defaultValue={sp.channel ?? ""} className="ml-2 rounded border px-2 py-1">
            <option value="">all</option>
            {["portal", "email", "whatsapp", "sms", "phone_note"].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="text-xs">Search<input name="q" defaultValue={sp.q ?? ""} className="ml-2 rounded border px-2 py-1" /></label>
        <button type="submit" className="rounded border px-3 py-1 text-xs">Apply</button>
      </form>
      {rows.length === 0 ? (
        <div className="rounded-md border">
          <EmptyState
            icon={MessageSquare}
            title={sp.q || sp.direction || sp.channel ? "No messages match those filters" : "No messages yet"}
            description={sp.q || sp.direction || sp.channel
              ? "Try clearing filters or the search term."
              : "Comms captures portal replies, outbound client emails, and WhatsApp / SMS logs. Compose a message to get started."}
            cta={!sp.q && !sp.direction && !sp.channel && (
              <Link href="/dashboard/comms/compose"><Button>Compose</Button></Link>
            )}
          />
        </div>
      ) : (
      <div className="rounded-md border">
        <Table>
          <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Client</TableHead><TableHead>Dir</TableHead><TableHead>Channel</TableHead><TableHead>Subject / preview</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</TableCell>
                <TableCell>{r.clientName ?? "—"}</TableCell>
                <TableCell>{r.direction}</TableCell>
                <TableCell>{r.channel}</TableCell>
                <TableCell className="max-w-md truncate">
                  <Link href={`/dashboard/comms/${r.id}`} className="underline">
                    {r.subject ?? r.body.slice(0, 120)}
                  </Link>
                </TableCell>
                <TableCell className="text-xs">{r.status}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      )}
    </div>
  );
}
