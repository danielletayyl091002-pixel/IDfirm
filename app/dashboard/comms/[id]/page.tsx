import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { getComm } from "@/lib/db/queries/comms";
import { EntityPanels } from "@/components/linked-entities/entity-panels";
import { MessageActions } from "./actions-client";

export default async function CommDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const m = await getComm(s.firmId, id);
  if (!m) notFound();
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/dashboard/comms" className="text-xs text-muted-foreground hover:underline">← All messages</Link>
      <div>
        <h1 className="text-2xl font-semibold">{m.subject ?? (m.direction === "inbound" ? "Inbound message" : "Outbound message")}</h1>
        <p className="text-sm text-muted-foreground">{m.direction} · {m.channel} · status {m.status} · {new Date(m.createdAt).toLocaleString()}</p>
      </div>
      <div className="whitespace-pre-wrap rounded-md border bg-muted/30 p-4 text-sm">{m.body}</div>
      <MessageActions id={m.id} direction={m.direction} currentStatus={m.status} />
      <EntityPanels firmId={s.firmId} entityType="comms_message" entityId={m.id} currentUserId={s.userId} className="mt-6" />
    </div>
  );
}
