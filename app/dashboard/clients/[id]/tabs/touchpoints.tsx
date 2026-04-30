import { CalendarClock, CheckCircle2 } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import {
  CompleteTouchpointButton, SkipTouchpointButton, AddCustomTouchpointButton,
} from "../_dialogs/touchpoint-actions";

type Touchpoint = {
  id: string;
  clientId: string;
  projectId: string | null;
  touchpointType: string;
  status: string;
  dueAt: string | Date;
  completedAt: string | Date | null;
  title: string;
  notes: string | null;
  skipReason: string | null;
  linkedCommsId?: string | null;
};

export function TouchpointsTab({
  clientId, touchpoints, canManage,
}: { clientId: string; touchpoints: Touchpoint[]; canManage: boolean }) {
  const scheduled = touchpoints.filter((t) => t.status === "scheduled");
  const past = touchpoints.filter((t) => t.status !== "scheduled");

  return (
    <div className="space-y-6">
      <ContentCard>
        <ContentCardHeader
          title="Scheduled touchpoints"
          subtitle={`${scheduled.length} upcoming`}
          action={canManage ? <AddCustomTouchpointButton clientId={clientId} /> : undefined}
        />
        <ContentCardBody>
          {scheduled.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scheduled touchpoints.</p>
          ) : (
            <ul className="space-y-2">
              {scheduled.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <CalendarClock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      {t.title}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {new Date(t.dueAt).toLocaleDateString()} · {t.touchpointType.replace(/_/g, " ")}
                    </div>
                    {t.notes && <div className="mt-1 text-xs italic text-muted-foreground">{t.notes}</div>}
                  </div>
                  {canManage && (
                    <div className="flex gap-2">
                      <CompleteTouchpointButton touchpointId={t.id} clientId={clientId} />
                      <SkipTouchpointButton touchpointId={t.id} clientId={clientId} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </ContentCardBody>
      </ContentCard>

      <ContentCard>
        <ContentCardHeader title="Past touchpoints" subtitle={`${past.length} completed/skipped`} />
        <ContentCardBody>
          {past.length === 0 ? (
            <p className="text-sm text-muted-foreground">No history yet.</p>
          ) : (
            <ul className="space-y-2">
              {past.slice(0, 30).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 p-3 text-sm">
                  <div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className={`h-3.5 w-3.5 ${t.status === "completed" ? "text-emerald-600" : "text-muted-foreground"}`} />
                      {t.title}
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] capitalize text-muted-foreground">{t.status}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {t.completedAt ? new Date(t.completedAt).toLocaleDateString() : new Date(t.dueAt).toLocaleDateString()}
                    </div>
                    {t.skipReason && <div className="mt-1 text-xs italic text-muted-foreground">Skipped: {t.skipReason}</div>}
                    {t.linkedCommsId && <div className="mt-1 text-xs text-muted-foreground">Linked comms: {t.linkedCommsId.slice(0, 8)}…</div>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </ContentCardBody>
      </ContentCard>
    </div>
  );
}
