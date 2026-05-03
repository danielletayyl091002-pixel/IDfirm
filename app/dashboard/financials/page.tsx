import { redirect } from "next/navigation";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import {
  getCashflowForecast, listAllProjectMetrics,
  getVendorConcentration, getSubcontractorConcentration, getARAgingPerClient,
} from "@/lib/db/queries/financial-metrics";
import { FinancialsTabs } from "./_tabs/tabs-client";
import { CashflowTab } from "./_tabs/cashflow";
import { ProjectPLTab } from "./_tabs/project-pl";
import { DesignerPerfTab } from "./_tabs/designer-perf";
import { ARAgingTab } from "./_tabs/ar-aging";
import { ConcentrationTab } from "./_tabs/concentration";

export const dynamic = "force-dynamic";

const ALL = ["cashflow", "project-pl", "designer-perf", "ar-aging", "concentration"] as const;
type TabKey = typeof ALL[number];

export default async function FinancialsPage({
  searchParams,
}: { searchParams: Promise<{ tab?: string }> }) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  const canFull = hasPermission(s, "FINANCIALS_FULL_ACCESS");
  const canOwn = hasPermission(s, "FINANCIALS_OWN_PROJECTS");
  if (!canFull && !canOwn) redirect("/dashboard");

  const canCashflow = hasPermission(s, "FINANCIALS_CASHFLOW");
  const canDesigner = hasPermission(s, "FINANCIALS_DESIGNER_PERFORMANCE");
  const canAR = hasPermission(s, "FINANCIALS_AR_AGING");
  const canConcentration = hasPermission(s, "FINANCIALS_CONCENTRATION");

  const visible: { key: TabKey; label: string }[] = [];
  if (canCashflow) visible.push({ key: "cashflow", label: "Cashflow" });
  visible.push({ key: "project-pl", label: "Project P&L" });
  if (canDesigner) visible.push({ key: "designer-perf", label: "Designer Performance" });
  if (canAR) visible.push({ key: "ar-aging", label: "AR Aging" });
  if (canConcentration) visible.push({ key: "concentration", label: "Concentration Risk" });

  const sp = await searchParams;
  // Accept "project-pnl" as an alias for "project-pl" — common typo / how
  // the abbreviation is most often spelled (P&L → PnL).
  const rawTab = sp.tab === "project-pnl" ? "project-pl" : sp.tab;
  const requested = (ALL as readonly string[]).includes(rawTab ?? "") ? (rawTab as TabKey) : (visible[0]?.key ?? "project-pl");
  const active: TabKey = visible.find((v) => v.key === requested) ? requested : (visible[0]?.key ?? "project-pl");

  // Parallel-fetch only what's needed for the active tab.
  const [cashflow, projects, vendors, subs, aging] = await Promise.all([
    active === "cashflow" && canCashflow ? getCashflowForecast(s.firmId) : null,
    (active === "project-pl" || active === "designer-perf") ? listAllProjectMetrics(s.firmId) : null,
    active === "concentration" && canConcentration ? getVendorConcentration(s.firmId) : null,
    active === "concentration" && canConcentration ? getSubcontractorConcentration(s.firmId) : null,
    active === "ar-aging" && canAR ? getARAgingPerClient(s.firmId) : null,
  ]);

  return (
    <div>
      <PageHeader title="Financials" subtitle="Job costing · cashflow · designer performance · AR · concentration" />
      <div className="mb-6">
        <FinancialsTabs activeTab={active} visibleTabs={visible} />
      </div>

      {active === "cashflow" && canCashflow && <CashflowTab snapshot={cashflow} />}
      {active === "project-pl" && projects && (
        <ProjectPLTab rows={projects} userId={s.id} role={s.role} canFull={canFull} />
      )}
      {active === "designer-perf" && canDesigner && projects && <DesignerPerfTab rows={projects} />}
      {active === "ar-aging" && canAR && aging && <ARAgingTab rows={aging} />}
      {active === "concentration" && canConcentration && vendors && subs && (
        <ConcentrationTab vendors={vendors} subs={subs} />
      )}
      {visible.length === 0 && (
        <ContentCard>
          <ContentCardBody>
            <p className="text-sm text-muted-foreground">No financial views available for your role.</p>
          </ContentCardBody>
        </ContentCard>
      )}
    </div>
  );
}
