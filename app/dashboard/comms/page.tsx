import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listComms } from "@/lib/db/queries/comms";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { CommsTableClient } from "./table-client";
import { COMMS_CHANNEL_LABELS, type CommsChannel } from "@/lib/ui/enum-labels";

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
    <div>
      <PageHeader
        title="Comms"
        subtitle={`${rows.length} messages across channels`}
        actions={<Link href="/dashboard/comms/compose"><Button>Compose</Button></Link>}
      />
      <form className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4 shadow-sm">
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium uppercase tracking-wider text-muted-foreground">Direction</span>
          <select name="direction" defaultValue={sp.direction ?? ""} className="rounded-md border bg-background px-2 py-1 text-sm">
            <option value="">all</option><option value="inbound">inbound</option><option value="outbound">outbound</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium uppercase tracking-wider text-muted-foreground">Channel</span>
          <select name="channel" defaultValue={sp.channel ?? ""} className="rounded-md border bg-background px-2 py-1 text-sm">
            <option value="">all</option>
            {(["portal", "email", "whatsapp", "sms", "phone_note"] as CommsChannel[]).map((c) => <option key={c} value={c}>{COMMS_CHANNEL_LABELS[c]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium uppercase tracking-wider text-muted-foreground">Search</span>
          <input name="q" defaultValue={sp.q ?? ""} className="rounded-md border bg-background px-2 py-1 text-sm" />
        </label>
        <Button type="submit" size="sm" variant="outline">Apply</Button>
      </form>
      {rows.length === 0 ? (
        <ContentCard>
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
        </ContentCard>
      ) : (
        <CommsTableClient rows={rows} />
      )}
    </div>
  );
}
