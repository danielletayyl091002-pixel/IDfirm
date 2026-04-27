import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { centsToSgd } from "@/lib/utils";
import { Shield } from "lucide-react";
import type { DepositProtectionStatus } from "@/lib/db/schema";
import { ReleaseMilestoneButton } from "./release-milestone-button";

const STATUS_TONE: Record<DepositProtectionStatus, string> = {
  not_applicable: "bg-muted text-muted-foreground",
  held_in_escrow: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  partially_released: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  fully_released: "bg-success/15 text-success",
  disputed: "bg-destructive/15 text-destructive",
  forfeited: "bg-destructive/15 text-destructive",
};

const STATUS_LABEL: Record<DepositProtectionStatus, string> = {
  not_applicable: "N/A",
  held_in_escrow: "Held in escrow",
  partially_released: "Partial",
  fully_released: "Released",
  disputed: "Disputed",
  forfeited: "Forfeited",
};

export type DepositProtectionCardData = {
  protection: {
    id: string;
    protectionStatus: DepositProtectionStatus;
    totalDepositCents: number;
    releasedCents: number;
    forfeitedCents: number;
    escrowProvider: string | null;
    escrowReference: string | null;
  };
  schedule: Array<{
    id: string;
    milestoneId: string;
    milestoneTitle: string | null;
    milestoneStatus: string | null;
    releasePctBps: number;
    releaseAmountCents: number;
    releasedAt: string | null;
  }>;
  canRelease: boolean;
};

export function DepositProtectionCard({ data }: { data: DepositProtectionCardData }) {
  const { protection, schedule, canRelease } = data;
  const remaining = protection.totalDepositCents - protection.releasedCents - protection.forfeitedCents;

  return (
    <ContentCard>
      <ContentCardHeader
        title={
          <span className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-primary" />
            Deposit protection
            <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_TONE[protection.protectionStatus]}`}>
              {STATUS_LABEL[protection.protectionStatus]}
            </span>
          </span>
        }
        subtitle={protection.escrowProvider
          ? `Escrow: ${protection.escrowProvider}${protection.escrowReference ? ` · ${protection.escrowReference}` : ""}`
          : "CaseTrust deposit protection"}
      />
      <ContentCardBody>
        <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
          <Stat label="Total" value={centsToSgd(protection.totalDepositCents)} />
          <Stat label="Released" value={centsToSgd(protection.releasedCents)} tone="text-success" />
          <Stat label="Forfeited" value={centsToSgd(protection.forfeitedCents)} tone="text-destructive" />
          <Stat label="Remaining" value={centsToSgd(Math.max(0, remaining))} />
        </div>
        {schedule.length === 0 ? (
          <p className="text-xs text-muted-foreground">No release schedule yet.</p>
        ) : (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Release schedule</div>
            <ul className="space-y-1">
              {schedule.map((s) => {
                const released = !!s.releasedAt;
                const milestoneCompleted = s.milestoneStatus === "completed";
                return (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{s.milestoneTitle ?? s.milestoneId.slice(0, 8)}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {(s.releasePctBps / 100).toFixed(2)}% · {centsToSgd(s.releaseAmountCents)}
                        {released && s.releasedAt && ` · released ${new Date(s.releasedAt).toLocaleDateString()}`}
                      </div>
                    </div>
                    {released ? (
                      <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] text-success">Released</span>
                    ) : canRelease && milestoneCompleted ? (
                      <ReleaseMilestoneButton protectionId={protection.id} milestoneId={s.milestoneId} />
                    ) : (
                      <span className="text-[11px] text-muted-foreground">
                        {milestoneCompleted ? "—" : "milestone pending"}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-mono text-sm tabular-nums ${tone ?? ""}`}>{value}</div>
    </div>
  );
}
