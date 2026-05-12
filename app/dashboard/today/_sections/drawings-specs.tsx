import Link from "next/link";
import { ScrollText, FolderOpen } from "lucide-react";
import {
  ContentCard, ContentCardBody, ContentCardHeader,
} from "@/components/layout/content-card";

type DrawingsAndSpecsData = {
  drawingTasks: Array<{
    id: string;
    title: string;
    dueDate: string | null;
    priority: string;
    projectId: string | null;
    projectName: string | null;
  }>;
  drawingDocsByProject: Array<{
    projectId: string;
    projectName: string;
    drawingDocsCount: number;
  }>;
};

/**
 * Slice multi-role-audit (DR-C1 / DR-H1) — Draftsperson Today section.
 * Minimum surface: drawing/spec tasks + drawings-folder doc counts on
 * visible projects. Bigger workflows deferred (see audit appendix).
 */
export function DrawingsAndSpecsSection({ data }: { data: DrawingsAndSpecsData }) {
  const totalTasks = data.drawingTasks.length;
  const totalDocs = data.drawingDocsByProject.reduce((s, p) => s + p.drawingDocsCount, 0);
  if (totalTasks === 0 && totalDocs === 0) {
    return (
      <ContentCard>
        <ContentCardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <ScrollText className="h-4 w-4 text-muted-foreground" /> Drawings & specs
            </span>
          }
          subtitle="Nothing assigned right now."
        />
      </ContentCard>
    );
  }

  return (
    <ContentCard>
      <ContentCardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-muted-foreground" /> Drawings & specs
          </span>
        }
        subtitle={`${totalTasks} task${totalTasks === 1 ? "" : "s"} · ${totalDocs} drawing-folder doc${totalDocs === 1 ? "" : "s"}`}
      />
      <ContentCardBody>
        {totalTasks > 0 && (
          <div className="mb-4">
            <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Your drawing / spec tasks
            </h4>
            <ul className="space-y-1.5">
              {data.drawingTasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-2 truncate">
                    <span className="truncate">{t.title}</span>
                    {t.projectName && (
                      <Link
                        href={`/dashboard/projects/${t.projectId}` as never}
                        className="text-xs text-muted-foreground hover:underline"
                      >
                        · {t.projectName}
                      </Link>
                    )}
                  </div>
                  {t.dueDate && (
                    <span className="text-xs text-muted-foreground tabular-nums">{t.dueDate}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {data.drawingDocsByProject.length > 0 && (
          <div>
            <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Drawings folders by project
            </h4>
            <ul className="space-y-1.5">
              {data.drawingDocsByProject.map((p) => (
                <li key={p.projectId} className="flex items-center justify-between gap-3 text-sm">
                  <Link
                    href={`/dashboard/projects/${p.projectId}?tab=documents` as never}
                    className="inline-flex items-center gap-2 truncate hover:underline"
                  >
                    <FolderOpen className="h-3 w-3 text-muted-foreground" />
                    <span className="truncate">{p.projectName}</span>
                  </Link>
                  <span className="text-xs text-muted-foreground tabular-nums">{p.drawingDocsCount} doc{p.drawingDocsCount === 1 ? "" : "s"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
