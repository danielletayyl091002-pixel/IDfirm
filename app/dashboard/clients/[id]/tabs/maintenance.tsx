import { Wrench } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { CreateContractButton, CompleteVisitButton } from "../_dialogs/maintenance-actions";

type Contract = {
  id: string;
  status: string;
  serviceType: string;
  frequency: string;
  startDate: string;
  endDate: string;
  annualValueCents: number;
  visitValueCents: number;
  notes: string | null;
};

type Visit = {
  id: string;
  contractId: string;
  scheduledDate: string;
  visitStatus: string;
  completedAt: string | Date | null;
  notes: string | null;
};

export function MaintenanceTab({
  clientId, contracts, visitsByContract, canManage,
}: { clientId: string; contracts: Contract[]; visitsByContract: Map<string, Visit[]>; canManage: boolean }) {
  const active = contracts.filter((c) => c.status === "active" || c.status === "paused" || c.status === "renewing");
  const inactive = contracts.filter((c) => !active.includes(c));
  const totalARR = active.reduce((sum, c) => sum + c.annualValueCents, 0);

  return (
    <div className="space-y-6">
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Wrench className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Active contracts
            </span>
          }
          subtitle={`${active.length} contract${active.length === 1 ? "" : "s"} · ${centsToSgd(totalARR)} ARR`}
          action={canManage ? <CreateContractButton clientId={clientId} /> : undefined}
        />
        <ContentCardBody>
          {active.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active contracts.</p>
          ) : (
            <ul className="space-y-3">
              {active.map((c) => {
                const visits = visitsByContract.get(c.id) ?? [];
                const upcoming = visits.filter((v) => v.visitStatus === "scheduled");
                return (
                  <li key={c.id} className="rounded-md border bg-background p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium capitalize">
                          {c.serviceType.replace(/_/g, " ")} · {c.frequency.replace(/_/g, " ")}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {c.startDate} → {c.endDate} · {centsToSgd(c.annualValueCents)} / yr · {centsToSgd(c.visitValueCents)} / visit
                        </div>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ${c.status === "active" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : c.status === "paused" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground"}`}>
                        {c.status}
                      </span>
                    </div>

                    {upcoming.length > 0 && (
                      <div className="mt-3 border-t pt-2">
                        <div className="mb-1 text-[11px] uppercase tracking-wider text-muted-foreground">Upcoming visits</div>
                        <ul className="space-y-1.5">
                          {upcoming.slice(0, 6).map((v) => (
                            <li key={v.id} className="flex items-center justify-between gap-2 text-xs">
                              <span className="tabular-nums">{v.scheduledDate}</span>
                              {canManage && (
                                <CompleteVisitButton visitId={v.id} clientId={clientId} />
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </ContentCardBody>
      </ContentCard>

      {inactive.length > 0 && (
        <ContentCard>
          <ContentCardHeader title="Past contracts" subtitle={`${inactive.length} cancelled/expired`} />
          <ContentCardBody>
            <ul className="space-y-2">
              {inactive.map((c) => (
                <li key={c.id} className="rounded-md border bg-muted/40 p-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="capitalize">{c.serviceType.replace(/_/g, " ")} · {c.frequency.replace(/_/g, " ")}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">{c.status}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">{c.startDate} → {c.endDate}</div>
                </li>
              ))}
            </ul>
          </ContentCardBody>
        </ContentCard>
      )}
    </div>
  );
}
