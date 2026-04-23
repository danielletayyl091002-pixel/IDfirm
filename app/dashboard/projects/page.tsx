import Link from "next/link";
import { redirect } from "next/navigation";
import { FolderKanban } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { listProjects, countProjectsByPhase, type ProjectSort } from "@/lib/db/queries/projects";
import { PROJECT_PHASES, PHASE_LABELS, PHASE_GROUPS, type ProjectPhase } from "@/lib/project-execution/phases";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { ProjectsTableClient } from "./projects-table-client";
import { centsToSgd } from "@/lib/utils";

const PROJECT_STATUSES = ["active", "on_hold", "completed", "cancelled"] as const;
const ALLOWED_SORTS: readonly ProjectSort[] = [
  "created_at:desc", "created_at:asc",
  "target_completion_date:asc", "target_completion_date:desc",
  "name:asc", "name:desc",
];

function coerceSort(raw: string | undefined): ProjectSort {
  return (raw && (ALLOWED_SORTS as readonly string[]).includes(raw)) ? (raw as ProjectSort) : "created_at:desc";
}
function coerceStatus(raw: string | undefined): (typeof PROJECT_STATUSES)[number] | undefined {
  return raw && (PROJECT_STATUSES as readonly string[]).includes(raw) ? raw as (typeof PROJECT_STATUSES)[number] : undefined;
}
function coercePhase(raw: string | undefined): ProjectPhase | undefined {
  return raw && (PROJECT_PHASES as readonly string[]).includes(raw) ? raw as ProjectPhase : undefined;
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; q?: string; sort?: string; status?: string; phase?: string; owner?: string; cursor?: string }>;
}) {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  const sp = await searchParams;
  const view = sp.view === "board" ? "board" : "table";

  const { rows, nextCursor } = await listProjects({
    firmId: s.firmId,
    search: sp.q?.trim() || undefined,
    sort: coerceSort(sp.sort),
    cursor: sp.cursor ?? null,
    viewer: { id: s.id, role: s.role },
    filters: {
      status: coerceStatus(sp.status),
      phase: coercePhase(sp.phase),
      ownerUserId: sp.owner || undefined,
    },
  });
  const hasPrev = Boolean(sp.cursor);
  const searched = Boolean(sp.q?.trim());

  // For board view: fetch counts (cheap) and render the whole page worth
  // of rows grouped by phase. Paginate later if counts get large.
  const phaseCounts = view === "board" ? await countProjectsByPhase(s.firmId) : ({} as Record<ProjectPhase, number>);

  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle="Every active renovation project — from briefing through defect-liability."
        actions={
          <>
            <Link href={`/dashboard/projects?view=${view === "board" ? "table" : "board"}` as never}>
              <Button variant="outline" size="sm">{view === "board" ? "Table view" : "Board view"}</Button>
            </Link>
            <Link href="/dashboard/projects/new"><Button>New project</Button></Link>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput placeholder="Search project, client, or address…" className="w-80" />
        <FilterPills currentStatus={sp.status} currentPhase={sp.phase} />
      </div>

      {view === "board" ? (
        <BoardView rows={rows} counts={phaseCounts} />
      ) : rows.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={FolderKanban}
            title={searched ? "No projects match that search" : "No projects yet"}
            description={searched
              ? "Try a different keyword, or clear the search."
              : "Create a project from an accepted quote or start a blank one. Milestones auto-populate for each phase."}
            cta={!searched && <Link href="/dashboard/projects/new"><Button>New project</Button></Link>}
          />
        </ContentCard>
      ) : (
        <ProjectsTableClient rows={rows} />
      )}

      {view === "table" && rows.length > 0 && (
        <div className="mt-4">
          <PaginationBar rowsOnPage={rows.length} nextCursor={nextCursor} hasPrev={hasPrev} />
        </div>
      )}
    </div>
  );
}

function FilterPills({ currentStatus, currentPhase }: { currentStatus: string | undefined; currentPhase: string | undefined }) {
  // Cheap filter pills that preserve ?q but clear ?cursor via Link hrefs.
  const pill = (label: string, k: string, v: string | null, active: boolean) => {
    const sp = new URLSearchParams();
    if (v) sp.set(k, v);
    return (
      <Link
        key={`${k}:${v ?? "none"}`}
        href={`/dashboard/projects?${sp.toString()}` as never}
        className={`rounded-full border px-3 py-1 text-xs transition-colors ${active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
      >
        {label}
      </Link>
    );
  };
  return (
    <>
      {pill("All statuses", "status", null, !currentStatus)}
      {PROJECT_STATUSES.map((st) => pill(st.replace("_", " "), "status", st, currentStatus === st))}
      {currentPhase && <span className="ml-2 text-xs text-muted-foreground">· phase: {currentPhase}</span>}
    </>
  );
}

function BoardView({ rows, counts }: { rows: Awaited<ReturnType<typeof listProjects>>["rows"]; counts: Record<ProjectPhase, number> }) {
  // Group current-page rows by phase. For very large workspaces this shows
  // only the first page per phase; page-level pagination is deferred.
  const byPhase = new Map<ProjectPhase, typeof rows>();
  for (const p of PROJECT_PHASES) byPhase.set(p, []);
  for (const r of rows) byPhase.get(r.currentPhase)!.push(r);

  const groups: { section: string; phases: ProjectPhase[] }[] = [
    { section: "Design", phases: PHASE_GROUPS.design },
    { section: "Permit", phases: PHASE_GROUPS.permit },
    { section: "Construction", phases: PHASE_GROUPS.construction },
    { section: "Completion", phases: PHASE_GROUPS.completion },
  ];

  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <section key={g.section} className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.section}</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {g.phases.map((phase) => {
              const items = byPhase.get(phase) ?? [];
              const total = counts[phase] ?? 0;
              return (
                <div key={phase} className="rounded-2xl border bg-card p-4 shadow-sm">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-medium">{PHASE_LABELS[phase]}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">{total}</span>
                  </div>
                  {items.length === 0 ? (
                    <p className="text-xs text-muted-foreground">—</p>
                  ) : (
                    <ul className="space-y-2">
                      {items.slice(0, 5).map((p) => (
                        <li key={p.id}>
                          <Link href={`/dashboard/projects/${p.id}` as never} className="block rounded-lg border bg-background p-3 transition-colors hover:bg-muted">
                            <div className="truncate text-sm font-medium">{p.name}</div>
                            <div className="truncate text-xs text-muted-foreground">{p.clientName}</div>
                            {p.targetCompletionDate && (
                              <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">Target {p.targetCompletionDate}</div>
                            )}
                            {p.budgetTotalCents > 0 && (
                              <div className="text-[11px] text-muted-foreground tabular-nums">Budget {centsToSgd(p.budgetTotalCents)}</div>
                            )}
                          </Link>
                        </li>
                      ))}
                      {total > items.length && (
                        <li className="text-center text-xs text-muted-foreground">+ {total - items.length} more · <Link href={`/dashboard/projects?view=table&phase=${phase}` as never} className="underline">view all</Link></li>
                      )}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
