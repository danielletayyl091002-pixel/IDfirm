import Link from "next/link";
import { redirect } from "next/navigation";
import { Scale } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { listDisputes } from "@/lib/db/queries/disputes";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import type { DisputeStatus, DisputeCategory } from "@/lib/db/schema";
import { StatusPill, CategoryPill } from "./_parts/pills";
import { RaiseDisputeButton } from "./_parts/raise-button";

const STATUS_VALUES: DisputeStatus[] = [
  "raised", "under_review", "response_drafted",
  "resolved_amicable", "escalated_to_casetrust", "closed",
];
const CATEGORY_VALUES: DisputeCategory[] = [
  "workmanship_quality", "delay", "payment", "scope_change",
  "material_substitution", "safety", "other",
];

const STATUS_LABELS: Record<DisputeStatus, string> = {
  raised: "Raised",
  under_review: "Under review",
  response_drafted: "Response drafted",
  resolved_amicable: "Resolved",
  escalated_to_casetrust: "Escalated",
  closed: "Closed",
};

const CATEGORY_LABELS: Record<DisputeCategory, string> = {
  workmanship_quality: "Workmanship",
  delay: "Delay",
  payment: "Payment",
  scope_change: "Scope change",
  material_substitution: "Material",
  safety: "Safety",
  other: "Other",
};

export const dynamic = "force-dynamic";

export default async function DisputesPage({
  searchParams,
}: { searchParams: Promise<{ status?: string; category?: string; q?: string; escalated?: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "DISPUTE_VIEW")) redirect("/dashboard");

  const sp = await searchParams;
  const status = STATUS_VALUES.includes(sp.status as DisputeStatus) ? (sp.status as DisputeStatus) : undefined;
  const category = CATEGORY_VALUES.includes(sp.category as DisputeCategory) ? (sp.category as DisputeCategory) : undefined;
  const escalated = sp.escalated === "1" ? true : sp.escalated === "0" ? false : undefined;
  const q = sp.q?.trim() || undefined;

  const rows = await listDisputes(s.firmId, {
    status, category, escalated, projectSearch: q,
    viewer: { id: s.id, role: s.role },
  });

  const canRaise = hasPermission(s, "DISPUTE_RAISE");
  const today = Date.now();

  return (
    <div>
      <PageHeader
        title="Disputes"
        subtitle="CaseTrust dispute register — raised, in-flight, escalated."
        actions={canRaise ? <RaiseDisputeButton /> : null}
      />

      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <FilterPill label="All statuses" k="status" v={null} active={!status} sp={sp} />
        {STATUS_VALUES.map((st) => (
          <FilterPill key={st} label={STATUS_LABELS[st]} k="status" v={st} active={status === st} sp={sp} />
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <FilterPill label="All categories" k="category" v={null} active={!category} sp={sp} />
        {CATEGORY_VALUES.map((c) => (
          <FilterPill key={c} label={CATEGORY_LABELS[c]} k="category" v={c} active={category === c} sp={sp} />
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <FilterPill label="Any" k="escalated" v={null} active={escalated === undefined} sp={sp} />
        <FilterPill label="Escalated only" k="escalated" v="1" active={escalated === true} sp={sp} />
        <FilterPill label="Not escalated" k="escalated" v="0" active={escalated === false} sp={sp} />
      </div>
      <form className="mb-4" action="/dashboard/disputes" method="GET">
        {status && <input type="hidden" name="status" value={status} />}
        {category && <input type="hidden" name="category" value={category} />}
        {escalated !== undefined && <input type="hidden" name="escalated" value={escalated ? "1" : "0"} />}
        <input
          name="q" defaultValue={q ?? ""} placeholder="Search by project name…"
          className="w-full max-w-sm rounded-md border bg-transparent px-3 py-1.5 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </form>

      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={Scale}
            title="No disputes match these filters"
            description={canRaise
              ? "Adjust filters or raise a new dispute from a project page."
              : "Adjust filters to widen the view."}
          />
        </ContentCard>
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-2 sm:hidden">
            {rows.map((r) => {
              const days = Math.max(0, Math.floor((today - new Date(r.raisedAt).getTime()) / 86_400_000));
              return (
                <Link
                  key={r.id} href={`/dashboard/disputes/${r.id}`}
                  className="block rounded-md border bg-card p-3 hover:bg-muted/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium text-sm">{r.title}</div>
                    <StatusPill status={r.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{r.projectName ?? "Project"}</span>
                    <CategoryPill category={r.category} />
                    <span className="tabular-nums">{days}d open</span>
                    {r.amountInDisputeCents != null && (
                      <span className="font-mono">{centsToSgd(r.amountInDisputeCents)}</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
          {/* Desktop table */}
          <ContentCard padded={false} className="hidden sm:block">
            <ContentCardBody padded={false}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Title</TableHead>
                    <TableHead>Project</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Raised</TableHead>
                    <TableHead className="text-right">Days open</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => {
                    const days = Math.max(0, Math.floor((today - new Date(r.raisedAt).getTime()) / 86_400_000));
                    return (
                      <TableRow key={r.id}>
                        <TableCell>
                          <Link href={`/dashboard/disputes/${r.id}`} className="text-primary hover:underline">{r.title}</Link>
                        </TableCell>
                        <TableCell className="text-xs">
                          {r.projectName
                            ? <Link href={`/dashboard/projects/${r.projectId}`} className="hover:underline">{r.projectName}</Link>
                            : "—"}
                        </TableCell>
                        <TableCell><CategoryPill category={r.category} /></TableCell>
                        <TableCell><StatusPill status={r.status} /></TableCell>
                        <TableCell className="text-xs">{new Date(r.raisedAt).toLocaleDateString()}</TableCell>
                        <TableCell className="text-right tabular-nums text-xs">{days}</TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {r.amountInDisputeCents != null ? centsToSgd(r.amountInDisputeCents) : "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </ContentCardBody>
          </ContentCard>
        </>
      )}
    </div>
  );
}

function FilterPill({
  label, k, v, active, sp,
}: { label: string; k: string; v: string | null; active: boolean; sp: Record<string, string | undefined> }) {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(sp)) {
    if (key === k || val === undefined) continue;
    params.set(key, val);
  }
  if (v) params.set(k, v);
  const href = `/dashboard/disputes?${params.toString()}`;
  return (
    <Link
      href={href as never}
      className={`rounded-full border px-3 py-1 transition-colors ${
        active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}
