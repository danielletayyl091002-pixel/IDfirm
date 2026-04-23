import { redirect } from "next/navigation";
import Link from "next/link";
import { CheckSquare, ShieldCheck } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import {
  listPendingForUser, listReviewedByMe, listMyRequests,
} from "@/lib/db/queries/approvals";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { ApprovalCard } from "./approval-card";

const TABS = ["pending", "reviewed", "my-requests"] as const;
type Tab = (typeof TABS)[number];

export default async function ApprovalsPage({
  searchParams,
}: { searchParams: Promise<{ tab?: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  const sp = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "")
    ? sp.tab as Tab : "pending";

  const canReview = hasPermission(s, "APPROVAL_VIEW_QUEUE");
  const rows = tab === "pending" ? (canReview ? await listPendingForUser(s.firmId, s.id) : [])
             : tab === "reviewed" ? await listReviewedByMe(s.firmId, s.id)
             : await listMyRequests(s.firmId, s.id);

  return (
    <div>
      <PageHeader
        title="Approvals"
        subtitle={canReview ? "Pending reviews and audit trail." : "Your submitted approval requests."}
      />
      <div className="mb-4 flex flex-wrap gap-1">
        {canReview && <TabLink label="Pending review" tab="pending" current={tab} />}
        {canReview && <TabLink label="Reviewed by me" tab="reviewed" current={tab} />}
        <TabLink label="My requests" tab="my-requests" current={tab} />
      </div>

      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={tab === "pending" ? ShieldCheck : CheckSquare}
            title={
              tab === "pending" ? "No pending approvals"
              : tab === "reviewed" ? "You haven't reviewed any requests yet"
              : "You haven't submitted any requests"
            }
            description={
              tab === "pending" ? "When designers submit quotes or payment runs for approval, they land here."
              : tab === "reviewed" ? "Your approval history shows up here."
              : "Submit a quote / variation / payment run for approval to see it here."
            }
          />
        </ContentCard>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <ApprovalCard key={r.id} approval={r} currentUserId={s.id} canReview={canReview && r.status === "pending"} />
          ))}
        </div>
      )}
    </div>
  );
}

function TabLink({ label, tab, current }: { label: string; tab: string; current: string }) {
  const active = current === tab;
  return (
    <Link
      href={`/dashboard/approvals?tab=${tab}` as never}
      className={`rounded-full px-3 py-1 text-xs transition-colors ${
        active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}
