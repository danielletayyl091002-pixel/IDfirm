import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { getPermit, listPermitEvents } from "@/lib/db/queries/permits";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import { PERMIT_STATUS_LABELS, PERMIT_TYPE_LABELS } from "@/lib/permits/transitions";
import { StatusPill } from "../_parts/pills";
import { PermitActions } from "./actions-panel";
import { renderMarkdownTemplate } from "@/lib/permits/form-prefill";

const TABS = ["overview", "form", "submission", "decision", "activity"] as const;
type Tab = (typeof TABS)[number];

export default async function PermitDetailPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "PERMIT_VIEW")) redirect("/dashboard");
  const { id } = await params;
  const sp = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "overview";

  const permit = await getPermit(s.firmId, id);
  if (!permit) notFound();
  const events = await listPermitEvents(s.firmId, id);

  return (
    <div>
      <Link href={"/dashboard/permits" as never} className="mb-2 inline-block text-xs text-muted-foreground hover:underline">
        ← Back to permits
      </Link>
      <PageHeader
        title={PERMIT_TYPE_LABELS[permit.permitType]}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <StatusPill status={permit.status} />
            {permit.projectName && <Link href={`/dashboard/projects/${permit.projectId}` as never} className="text-muted-foreground hover:underline">· {permit.projectName}</Link>}
            {permit.submissionReference && <span className="text-xs text-muted-foreground">· ref {permit.submissionReference}</span>}
          </span>
        }
      />

      <div className="mb-4 flex flex-wrap gap-1">
        {TABS.map((t) => (
          <Link
            key={t}
            href={`/dashboard/permits/${id}?tab=${t}` as never}
            className={`rounded-md border px-3 py-1.5 text-xs transition-colors ${
              tab === t ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t === "overview" ? "Overview" : t === "form" ? "Form" :
             t === "submission" ? "Submission" : t === "decision" ? "Decision" : "Activity"}
          </Link>
        ))}
      </div>

      {tab === "overview" && <OverviewTab permit={permit} role={s.role} />}
      {tab === "form" && <FormTab permit={permit} canEdit={hasPermission(s, "PERMIT_EDIT_FORM")} />}
      {tab === "submission" && <SubmissionTab permit={permit} canSubmit={hasPermission(s, "PERMIT_SUBMIT")} />}
      {tab === "decision" && <DecisionTab permit={permit} canRecord={hasPermission(s, "PERMIT_RECORD_DECISION")} />}
      {tab === "activity" && <ActivityTab events={events} />}
    </div>
  );
}

function OverviewTab({ permit, role }: { permit: NonNullable<Awaited<ReturnType<typeof getPermit>>>; role: string }) {
  void role;
  return (
    <ContentCard>
      <ContentCardHeader title="Overview" subtitle="Detection rationale and key dates" />
      <ContentCardBody>
        <dl className="grid gap-3 md:grid-cols-2 text-sm">
          <KV k="Type" v={PERMIT_TYPE_LABELS[permit.permitType]} />
          <KV k="Status" v={PERMIT_STATUS_LABELS[permit.status]} />
          <KV k="Lead time" v={permit.leadTimeDays ? `${permit.leadTimeDays} days` : "—"} />
          <KV k="Submitted" v={permit.submittedAt ? new Date(permit.submittedAt).toLocaleString() : "—"} />
          <KV k="Decided" v={permit.decidedAt ? new Date(permit.decidedAt).toLocaleString() : "—"} />
          <KV k="Expiry" v={permit.expiryDate ?? "—"} />
        </dl>
        {permit.rationale && (
          <div className="mt-4 rounded-md border bg-muted/40 p-3 text-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Why this permit</div>
            <p className="mt-1">{permit.rationale}</p>
            {permit.triggeringScopeItems.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {permit.triggeringScopeItems.slice(0, 8).map((t) => (
                  <span key={t} className="rounded-full bg-background px-2 py-0.5 text-[11px] text-muted-foreground">{t}</span>
                ))}
              </div>
            )}
          </div>
        )}
        {permit.conditions && (
          <div className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">Conditions</div>
            <p className="mt-1 whitespace-pre-wrap">{permit.conditions}</p>
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}

function FormTab({ permit, canEdit }: { permit: NonNullable<Awaited<ReturnType<typeof getPermit>>>; canEdit: boolean }) {
  return (
    <ContentCard>
      <ContentCardHeader title="Form" subtitle="Pre-filled fields. Manual edits remove the auto-fill marker." />
      <ContentCardBody>
        <PermitActions permit={permit} canEdit={canEdit} />
        {Object.keys(permit.formData.values).length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No form data yet. Attach a template above.</p>
        ) : (
          <div className="mt-4 space-y-2">
            {Object.entries(permit.formData.values).map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3 border-b py-2 text-sm">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">{k}</span>
                <span className="font-mono">
                  {v === null || v === "" ? <span className="text-muted-foreground">—</span> : String(v)}
                  {permit.formData.autofilled[k] && <span className="ml-1 text-[10px] text-emerald-600">auto</span>}
                </span>
              </div>
            ))}
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}

function SubmissionTab({ permit, canSubmit }: { permit: NonNullable<Awaited<ReturnType<typeof getPermit>>>; canSubmit: boolean }) {
  return (
    <ContentCard>
      <ContentCardHeader title="Submission" />
      <ContentCardBody>
        {permit.submittedAt ? (
          <dl className="grid gap-3 text-sm">
            <KV k="Submitted at" v={new Date(permit.submittedAt).toLocaleString()} />
            <KV k="Reference" v={permit.submissionReference ?? "—"} />
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Not yet submitted.</p>
        )}
        {permit.formTemplateId && (
          <div className="mt-4 rounded-md border bg-muted/40 p-3 text-sm">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rendered application</div>
            <pre className="whitespace-pre-wrap text-xs">{renderMarkdownTemplate(
              "(template body lives in permit_form_templates.markdown_template — preview not loaded here.)",
              permit.formData.values,
            )}</pre>
          </div>
        )}
        {!canSubmit && <p className="mt-3 text-xs text-muted-foreground">Your role cannot submit permits.</p>}
      </ContentCardBody>
    </ContentCard>
  );
}

function DecisionTab({ permit, canRecord }: { permit: NonNullable<Awaited<ReturnType<typeof getPermit>>>; canRecord: boolean }) {
  void canRecord;
  return (
    <ContentCard>
      <ContentCardHeader title="Decision" />
      <ContentCardBody>
        {permit.decidedAt ? (
          <dl className="grid gap-3 text-sm">
            <KV k="Decided at" v={new Date(permit.decidedAt).toLocaleString()} />
            <KV k="Status" v={PERMIT_STATUS_LABELS[permit.status]} />
            <KV k="Expiry" v={permit.expiryDate ?? "—"} />
            <KV k="Notes" v={permit.decisionNotes ?? "—"} />
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">No decision recorded.</p>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}

function ActivityTab({ events }: { events: Awaited<ReturnType<typeof listPermitEvents>> }) {
  return (
    <ContentCard>
      <ContentCardHeader title="Activity" subtitle={`${events.length} event${events.length === 1 ? "" : "s"}`} />
      <ContentCardBody>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No events yet.</p>
        ) : (
          <ol className="space-y-3 text-sm">
            {events.map((e) => (
              <li key={e.id} className="border-l-2 border-primary/40 pl-3">
                <div className="text-xs text-muted-foreground tabular-nums">{new Date(e.occurredAt).toLocaleString()}</div>
                <div className="font-medium">{e.eventType}</div>
                {Object.keys(e.payload).length > 0 && (
                  <pre className="mt-1 max-w-full overflow-x-auto rounded bg-muted/50 p-2 text-[11px]">{JSON.stringify(e.payload, null, 2)}</pre>
                )}
              </li>
            ))}
          </ol>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}

function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b py-1.5">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}
