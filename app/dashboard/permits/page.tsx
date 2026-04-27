import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, FileWarning } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { listPermits } from "@/lib/db/queries/permits";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PERMIT_STATUS_LABELS, PERMIT_TYPE_LABELS } from "@/lib/permits/transitions";
import type { PermitStatus, PermitType } from "@/lib/db/schema";

const STATUS_VALUES: PermitStatus[] = [
  "not_required","required_not_started","drafting","pending_internal_review","submitted",
  "approved","approved_with_conditions","rejected","resubmitted","expired","cancelled",
];
const TYPE_VALUES: PermitType[] = [
  "hdb_renovation_permit","hdb_permit_to_renovate","bca_building_plan","bca_building_works","mcst_approval","other",
];

export default async function PermitsPage({
  searchParams,
}: { searchParams: Promise<{ status?: string; type?: string; q?: string; expiring?: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "PERMIT_VIEW")) redirect("/dashboard");

  const sp = await searchParams;
  const status = STATUS_VALUES.includes(sp.status as PermitStatus) ? sp.status as PermitStatus : undefined;
  const type = TYPE_VALUES.includes(sp.type as PermitType) ? sp.type as PermitType : undefined;
  const expiringDays = sp.expiring === "30" ? 30 : undefined;

  const rows = await listPermits(s.firmId, {
    status, permitType: type, search: sp.q?.trim() || undefined,
    expiringWithinDays: expiringDays,
  });

  return (
    <div>
      <PageHeader
        title="Permits"
        subtitle="HDB · BCA · MCST permits across all active projects."
      />

      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <FilterPill label="All" k="status" v={null} active={!status} />
        {STATUS_VALUES.map((st) => (
          <FilterPill key={st} label={PERMIT_STATUS_LABELS[st]} k="status" v={st} active={status === st} />
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <FilterPill label="All types" k="type" v={null} active={!type} />
        {TYPE_VALUES.map((tt) => (
          <FilterPill key={tt} label={PERMIT_TYPE_LABELS[tt]} k="type" v={tt} active={type === tt} />
        ))}
        <FilterPill label="Expiring within 30 days" k="expiring" v="30" active={expiringDays === 30} />
      </div>

      {rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={ShieldCheck}
            title="No permits match these filters"
            description="Adjust filters or trigger detection from a project page."
          />
        </ContentCard>
      ) : (
        <ContentCard padded={false}>
          <ContentCardBody padded={false}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Permit</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Expiry</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link href={`/dashboard/permits/${r.id}` as never} className="text-primary hover:underline">
                        {PERMIT_TYPE_LABELS[r.permitType]}
                      </Link>
                    </TableCell>
                    <TableCell>{r.projectName ?? "—"}</TableCell>
                    <TableCell>
                      <StatusPill status={r.status} />
                    </TableCell>
                    <TableCell className="text-xs">{r.submittedAt ? new Date(r.submittedAt).toLocaleDateString() : "—"}</TableCell>
                    <TableCell className="text-xs">{r.expiryDate ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ContentCardBody>
        </ContentCard>
      )}
      <FileWarning className="hidden" />
    </div>
  );
}

function FilterPill({ label, k, v, active }: { label: string; k: string; v: string | null; active: boolean }) {
  const sp = new URLSearchParams();
  if (v) sp.set(k, v);
  return (
    <Link
      href={`/dashboard/permits?${sp.toString()}` as never}
      className={`rounded-full border px-3 py-1 transition-colors ${
        active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}

export function StatusPill({ status }: { status: PermitStatus }) {
  const tone =
    status === "approved" || status === "approved_with_conditions" ? "bg-success/15 text-success" :
    status === "rejected" || status === "expired" ? "bg-destructive/15 text-destructive" :
    status === "submitted" ? "bg-blue-500/15 text-blue-600 dark:text-blue-400" :
    status === "required_not_started" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
    "bg-muted text-muted-foreground";
  return <span className={`rounded-full px-2 py-0.5 text-xs ${tone}`}>{PERMIT_STATUS_LABELS[status]}</span>;
}
