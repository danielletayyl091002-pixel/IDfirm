import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { getProjectFinancialMetrics } from "@/lib/db/queries/financial-metrics";

export async function JobCostingTab({
  firmId, projectId,
}: { firmId: string; projectId: string }) {
  const m = await getProjectFinancialMetrics(firmId, projectId);
  if (!m) {
    return (
      <ContentCard><ContentCardBody>
        <p className="text-sm text-muted-foreground">No financial snapshot yet for this project. Run <code>pnpm tsx scripts/refresh-financial-metrics.ts</code>.</p>
      </ContentCardBody></ContentCard>
    );
  }
  const computed = new Date(m.computedAt as unknown as string);
  const minutesAgo = Math.max(0, Math.floor((Date.now() - computed.getTime()) / 60_000));
  const variancePctBps = m.marginVariancePctBps;
  const tone = variancePctBps == null ? "" : variancePctBps < -1000 ? "text-destructive" : variancePctBps < 0 ? "text-amber-700" : "text-emerald-700";
  const completePct = Number(m.quotedCostCents) > 0
    ? Math.round((Number(m.actualCostCents) / Number(m.quotedCostCents)) * 100)
    : 0;
  const burn = (m.phaseBurnData as { phases?: Array<{ phase: string; costCents: number }> } | undefined)?.phases ?? [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Quoted margin" cents={Number(m.quotedMarginCents)} />
        <Stat label="Actual margin" cents={Number(m.actualMarginCents)} />
        <Stat label="Variance" cents={Number(m.marginVarianceCents)} tone={tone} />
        <ContentCard>
          <ContentCardBody>
            <div className="text-xs uppercase tracking-wider text-muted-foreground">% complete (cost basis)</div>
            <div className="font-serif text-2xl font-semibold tabular-nums">{completePct}%</div>
            {variancePctBps != null && <div className={`text-xs ${tone}`}>{(variancePctBps / 100).toFixed(1)}% margin variance</div>}
          </ContentCardBody>
        </ContentCard>
      </div>

      <ContentCard>
        <ContentCardHeader title="Cost breakdown" subtitle={`Computed ${minutesAgo} minute${minutesAgo === 1 ? "" : "s"} ago`} />
        <ContentCardBody>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Field label="Materials (quoted)" cents={Number(m.materialsQuotedCents)} />
            <Field label="Labor (quoted)" cents={Number(m.laborQuotedCents)} />
            <Field label="Supplier invoiced" cents={Number(m.supplierInvoicedCents)} />
            <Field label="Supplier paid" cents={Number(m.supplierPaidCents)} />
            <Field label="Sub committed" cents={Number(m.subcontractorCommittedCents)} />
            <Field label="Sub invoiced" cents={Number(m.subcontractorInvoicedCents)} />
            <Field label="AR outstanding" cents={Number(m.arOutstandingCents)} />
            <Field label="AR overdue" cents={Number(m.arOverdueCents)} tone={Number(m.arOverdueCents) > 0 ? "text-destructive" : ""} />
          </dl>
        </ContentCardBody>
      </ContentCard>

      {burn.length > 0 && (
        <ContentCard>
          <ContentCardHeader title="Phase burn" subtitle="Supplier-invoice spend grouped by phase" />
          <ContentCardBody>
            <div className="space-y-2">
              {burn.map((b) => (
                <div key={b.phase} className="flex items-center justify-between gap-3 rounded-md border bg-background p-2 text-sm">
                  <span className="capitalize">{b.phase.replace(/_/g, " ")}</span>
                  <span className="font-mono tabular-nums">{centsToSgd(b.costCents)}</span>
                </div>
              ))}
            </div>
          </ContentCardBody>
        </ContentCard>
      )}
    </div>
  );
}

function Stat({ label, cents, tone = "" }: { label: string; cents: number; tone?: string }) {
  const tonePicked = tone || (cents >= 0 ? "text-emerald-700" : "text-destructive");
  return (
    <ContentCard>
      <ContentCardBody>
        <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className={`font-serif text-2xl font-semibold tabular-nums ${tonePicked}`}>{centsToSgd(cents)}</div>
      </ContentCardBody>
    </ContentCard>
  );
}

function Field({ label, cents, tone = "" }: { label: string; cents: number; tone?: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className={`font-mono tabular-nums ${tone}`}>{centsToSgd(cents)}</dd>
    </div>
  );
}
