"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import {
  blacklistAction, restoreAction, markPreferredAction, updateSubcontractorAction,
} from "../../actions";
import type { SubcontractorRow } from "@/lib/db/queries/subcontractors";

type Props = {
  sub: SubcontractorRow;
  metrics: {
    onTimeRateBps: number | null;
    avgRatingBps: number | null;
    disputeRateBps: number | null;
    complianceCurrencyBps: number | null;
    reliabilityScoreBps: number | null;
    totalAssignments: number;
  } | null;
  canEdit: boolean;
  canBlacklist: boolean;
};

export function OverviewTab({ sub, metrics, canEdit, canBlacklist }: Props) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [name, setName] = React.useState(sub.name);
  const [companyName, setCompanyName] = React.useState(sub.companyName ?? "");
  const [contactName, setContactName] = React.useState(sub.contactName ?? "");
  const [contactPhone, setContactPhone] = React.useState(sub.contactPhone ?? "");
  const [contactEmail, setContactEmail] = React.useState(sub.contactEmail ?? "");

  async function togglePreferred() {
    setPending(true);
    try {
      const r = await markPreferredAction(sub.id, !sub.preferred);
      if (r.ok) { toast.success(sub.preferred ? "Unmarked preferred" : "Marked preferred"); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  async function blacklist() {
    const reason = window.prompt("Reason for blacklist:");
    if (!reason) return;
    setPending(true);
    try {
      const r = await blacklistAction(sub.id, reason);
      if (r.ok) { toast.success("Blacklisted"); router.refresh(); }
      else toast.error("Failed", { description: "message" in r ? r.message : r.error });
    } finally { setPending(false); }
  }

  async function restore() {
    setPending(true);
    try {
      const r = await restoreAction(sub.id);
      if (r.ok) { toast.success("Restored"); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  async function save() {
    setPending(true);
    try {
      const r = await updateSubcontractorAction(sub.id, {
        name,
        companyName: companyName.trim() || null,
        contactName: contactName.trim() || null,
        contactPhone: contactPhone.trim() || null,
        contactEmail: contactEmail.trim() || null,
      });
      if (r.ok) { toast.success("Saved"); setEditing(false); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ContentCard>
        <ContentCardHeader title="Contact" />
        <ContentCardBody>
          {editing ? (
            <div className="space-y-2">
              <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div><Label>Company</Label><Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} /></div>
              <div><Label>Contact name</Label><Input value={contactName} onChange={(e) => setContactName(e.target.value)} /></div>
              <div><Label>Phone</Label><Input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} /></div>
              <div><Label>Email</Label><Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} /></div>
              <div className="flex gap-2 pt-2">
                <Button size="sm" onClick={save} disabled={pending}>
                  {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Save
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <dl className="space-y-1.5 text-sm">
              <Row k="Name" v={sub.name} />
              <Row k="Company" v={sub.companyName ?? "—"} />
              <Row k="Contact" v={sub.contactName ?? "—"} />
              <Row k="Phone" v={sub.contactPhone ?? "—"} />
              <Row k="Email" v={sub.contactEmail ?? "—"} />
              <Row k="UEN" v={sub.uen ?? "—"} />
              <Row k="Preferred" v={sub.preferred ? "Yes" : "No"} />
              {sub.linkedVendorId && <Row k="Linked vendor" v={<a className="text-primary underline" href={`/dashboard/procurement/vendors/${sub.linkedVendorId}`}>View →</a>} />}
            </dl>
          )}
        </ContentCardBody>
      </ContentCard>

      <ContentCard>
        <ContentCardHeader title="Metrics & actions" />
        <ContentCardBody>
          <dl className="space-y-1 text-sm">
            <Row k="Reliability" v={metrics?.reliabilityScoreBps !== null && metrics?.reliabilityScoreBps !== undefined ? `${(metrics.reliabilityScoreBps / 100).toFixed(0)}%` : "—"} />
            <Row k="On-time rate" v={metrics?.onTimeRateBps !== null && metrics?.onTimeRateBps !== undefined ? `${(metrics.onTimeRateBps / 100).toFixed(0)}%` : "—"} />
            <Row k="Avg rating" v={metrics?.avgRatingBps !== null && metrics?.avgRatingBps !== undefined ? (1 + (metrics.avgRatingBps / 10000) * 4).toFixed(2) + " / 5" : "—"} />
            <Row k="Compliance currency" v={metrics?.complianceCurrencyBps !== null && metrics?.complianceCurrencyBps !== undefined ? `${(metrics.complianceCurrencyBps / 100).toFixed(0)}%` : "—"} />
            <Row k="Total assignments" v={metrics?.totalAssignments ?? 0} />
          </dl>
          <div className="mt-3 rounded-md border bg-muted/40 p-3 text-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">BizSAFE</div>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs">
              <span>{sub.bizsafeLevel ?? <span className="text-muted-foreground">Not set</span>}</span>
              <span className="tabular-nums text-muted-foreground">
                {sub.bizsafeExpiryDate ? `Expires ${sub.bizsafeExpiryDate}` : "No expiry on file"}
              </span>
            </div>
          </div>
          {sub.status === "blacklisted" && sub.blacklistReason && (
            <div className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
              <strong>Blacklisted:</strong> {sub.blacklistReason}
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {canEdit && !editing && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Edit</Button>}
            {canEdit && (
              <Button size="sm" variant="outline" onClick={togglePreferred} disabled={pending}>
                {sub.preferred ? "Unmark preferred" : "Mark preferred"}
              </Button>
            )}
            {canBlacklist && sub.status !== "blacklisted" && (
              <Button size="sm" variant="destructive" onClick={blacklist} disabled={pending}>Blacklist</Button>
            )}
            {canBlacklist && sub.status === "blacklisted" && (
              <Button size="sm" variant="outline" onClick={restore} disabled={pending}>Restore</Button>
            )}
          </div>
        </ContentCardBody>
      </ContentCard>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-dashed py-1 last:border-0">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}
