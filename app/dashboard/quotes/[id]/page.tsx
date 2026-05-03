import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { getQuoteWithLines, markDesignerViewed } from "@/lib/db/queries/quotes";
import { EntityPanels } from "@/components/linked-entities/entity-panels";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { QuoteEditor } from "./editor";
import { QuoteStatusBar } from "./status-bar";
import { withFirm } from "@/lib/db/client";
import { clientPortalEvents } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export default async function QuoteDetail({ params }: { params: Promise<{ id: string }> }) {
  const session = await getDevSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const result = await getQuoteWithLines(session.firmId, id);
  if (!result) notFound();
  const { quote, lines } = result;

  const events = await withFirm(session.firmId, (tx) =>
    tx.select().from(clientPortalEvents).where(eq(clientPortalEvents.quoteId, quote.id)).orderBy(clientPortalEvents.createdAt),
  );
  const sinceCutoff = quote.lastDesignerViewedAt ?? quote.createdAt;
  const unreadCount = events.filter((e) => e.createdAt > sinceCutoff).length;
  await markDesignerViewed(session.firmId, quote.id).catch(() => {});

  const frozen = quote.status !== "draft";
  const s = await sessionWithRole();
  const canSendDirectly = hasPermission(s, "QUOTE_SEND");
  // Convert-to-project gated on PROJECT_CREATE; reopen on QUOTE_EDIT_ANY
  // (reopen invalidates an outstanding portal token).
  const canConvertToProject = hasPermission(s, "PROJECT_CREATE");
  const canReopen = hasPermission(s, "QUOTE_EDIT_ANY");

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <Link href="/dashboard/quotes" className="text-xs text-muted-foreground hover:underline">← All quotes</Link>
          <h1 className="mt-1 text-2xl font-semibold">Quote v{quote.version}</h1>
          <p className="text-sm text-muted-foreground">
            Status: {quote.status} · {quote.generatedByAgent ? "agent-drafted" : "manual"} · id {quote.id.slice(0, 8)}
            {unreadCount > 0 && (
              <span className="ml-3 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                {unreadCount} new {unreadCount === 1 ? "comment" : "comments"}
              </span>
            )}
          </p>
        </div>
        <QuoteStatusBar
          quoteId={quote.id}
          status={quote.status}
          portalToken={quote.portalToken}
          sentAt={quote.sentAt ? quote.sentAt.toISOString() : null}
          expiresAt={quote.portalTokenExpiresAt ? quote.portalTokenExpiresAt.toISOString() : null}
          acceptedAt={quote.acceptedAt ? quote.acceptedAt.toISOString() : null}
          canSendDirectly={canSendDirectly}
          canConvertToProject={canConvertToProject}
          canReopen={canReopen}
        />
      </div>

      {frozen && (
        <div className="rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Edits frozen — quote is <b>{quote.status}</b>. Phase 1 does not support versioning.
        </div>
      )}

      <QuoteEditor
        quoteId={quote.id}
        initialLines={lines.map((l) => ({
          position: l.position, category: l.category, description: l.description,
          qty: l.qty, unit: l.unit, unitPriceCents: l.unitPriceCents, totalCents: l.totalCents,
          sourceMaterialId: l.sourceMaterialId, reasoning: l.reasoning, confidenceScoreBps: l.confidenceScoreBps,
        }))}
        initialMarginPctBps={quote.marginPctBps}
        initialSubtotalCents={quote.subtotalCents}
        initialGstCents={quote.gstCents}
        initialTotalCents={quote.totalCents}
        readOnly={frozen}
      />

      {events.length > 0 && (
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold uppercase text-muted-foreground">Activity</h2>
          <ul className="space-y-2 text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex items-start gap-3">
                <span className="w-40 text-xs text-muted-foreground">{new Date(e.createdAt).toLocaleString()}</span>
                <span>
                  <span className="font-medium">{e.eventType}</span>
                  {typeof (e.payload as Record<string, unknown>)?.body === "string" && (
                    <span className="text-muted-foreground"> — {String((e.payload as Record<string, unknown>).body)}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <EntityPanels firmId={session.firmId} entityType="quote" entityId={quote.id} currentUserId={session.userId} className="mt-6" />
    </div>
  );
}
