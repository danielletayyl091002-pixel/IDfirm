import Link from "next/link";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { centsToSgd } from "@/lib/utils";
import { PHASE_LABELS } from "@/lib/project-execution/phases";

type Project = {
  id: string;
  name: string;
  status: string;
  currentPhase: string;
  targetCompletionDate: string | null;
  budgetTotalCents: number;
  createdAt: string | Date;
};

export function ProjectsTab({ projects }: { projects: Project[] }) {
  return (
    <ContentCard>
      <ContentCardHeader title="Projects" subtitle={`${projects.length} total`} />
      <ContentCardBody padded={false}>
        {projects.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">No projects yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead>Phase</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Target</TableHead>
                <TableHead className="text-right">Budget</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {projects.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <Link href={`/dashboard/projects/${p.id}` as never} className="text-primary hover:underline">{p.name}</Link>
                  </TableCell>
                  <TableCell className="text-xs">{PHASE_LABELS[p.currentPhase as keyof typeof PHASE_LABELS]}</TableCell>
                  <TableCell className="text-xs capitalize">{p.status.replace("_", " ")}</TableCell>
                  <TableCell className="text-xs tabular-nums">{p.targetCompletionDate ?? "—"}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {p.budgetTotalCents > 0 ? centsToSgd(p.budgetTotalCents) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
