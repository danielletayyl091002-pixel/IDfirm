"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { centsToSgd } from "@/lib/utils";
import { updateDisputeStatusAction } from "../../actions";
import type { DisputeRow } from "@/lib/db/queries/disputes";
import type { DisputeStatus } from "@/lib/db/schema";
import { DISPUTE_STATUS_LABEL } from "../../_parts/pills";

type Perms = { canRespond: boolean; canEscalate: boolean; canClose: boolean };

const NEXT_BY_STATUS: Record<DisputeStatus, Array<{ to: DisputeStatus; label: string; permKey: keyof Perms }>> = {
  raised: [
    { to: "under_review", label: "Mark under review", permKey: "canRespond" },
  ],
  under_review: [
    { to: "resolved_amicable", label: "Mark resolved", permKey: "canClose" },
  ],
  response_drafted: [
    { to: "under_review", label: "Back to review", permKey: "canRespond" },
    { to: "resolved_amicable", label: "Mark resolved", permKey: "canClose" },
  ],
  resolved_amicable: [],
  escalated_to_casetrust: [
    { to: "resolved_amicable", label: "Mark resolved", permKey: "canClose" },
  ],
  closed: [],
};

export function OverviewTab({
  dispute, perms, daysOpen,
}: { dispute: DisputeRow; perms: Perms; daysOpen: number }) {
  const router = useRouter();
  const [pending, setPending] = React.useState<string | null>(null);

  async function transition(to: DisputeStatus) {
    setPending(to);
    try {
      const r = await updateDisputeStatusAction(dispute.id, to);
      if (r && "ok" in r && r.ok) { toast.success("Status updated"); router.refresh(); }
      else toast.error("Failed", { description: r && "error" in r ? String(r.error) : undefined });
    } finally { setPending(null); }
  }

  const transitions = NEXT_BY_STATUS[dispute.status] ?? [];

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <div className="space-y-4 md:col-span-2">
        <ContentCard>
          <ContentCardHeader title="Details" />
          <ContentCardBody>
            <dl className="grid gap-2 text-sm md:grid-cols-2">
              <Row k="Status" v={DISPUTE_STATUS_LABEL[dispute.status]} />
              <Row k="Category" v={dispute.category.replace(/_/g, " ")} />
              <Row k="Project" v={dispute.projectName
                ? <Link className="text-primary hover:underline" href={`/dashboard/projects/${dispute.projectId}`}>{dispute.projectName}</Link>
                : "—"} />
              <Row k="Client" v={<Link className="text-primary hover:underline" href={`/dashboard/clients/${dispute.clientId}`}>{dispute.clientId.slice(0, 8)}…</Link>} />
              <Row k="Raised" v={new Date(dispute.raisedAt).toLocaleString()} />
              <Row k="Days open" v={`${daysOpen}d`} />
              <Row k="Amount" v={dispute.amountInDisputeCents != null ? centsToSgd(dispute.amountInDisputeCents) : "—"} />
              <Row k="Raised by" v={dispute.raisedByParty} />
              <Row k="Assigned to" v={dispute.assignedToUserId ? dispute.assignedToUserId.slice(0, 8) + "…" : "Unassigned"} />
            </dl>
            <div className="mt-4 rounded-md border bg-muted/40 p-3 text-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Description</div>
              <p className="mt-1 whitespace-pre-wrap">{dispute.description}</p>
            </div>
          </ContentCardBody>
        </ContentCard>
      </div>
      <div className="space-y-4">
        <ContentCard>
          <ContentCardHeader title="Actions" subtitle="Status transitions" />
          <ContentCardBody>
            {transitions.length === 0 ? (
              <p className="text-xs text-muted-foreground">No transitions available from {DISPUTE_STATUS_LABEL[dispute.status]}.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {transitions.map((t) => {
                  const allowed = perms[t.permKey];
                  if (!allowed) return null;
                  return (
                    <Button
                      key={t.to} size="sm" variant="outline" disabled={pending !== null}
                      onClick={() => transition(t.to)}
                    >
                      {pending === t.to && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
                      {t.label}
                    </Button>
                  );
                })}
              </div>
            )}
            <p className="mt-3 text-[11px] text-muted-foreground">
              Use Response, Escalation, or Resolution tabs for tab-specific actions.
            </p>
          </ContentCardBody>
        </ContentCard>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed py-1 last:border-0">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}
