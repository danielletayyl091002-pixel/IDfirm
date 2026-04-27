import Link from "next/link";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AssignmentRow } from "@/lib/db/queries/subcontractor-assignments";

export function AssignmentsTab({ assignments }: { assignments: AssignmentRow[] }) {
  if (assignments.length === 0) {
    return (
      <ContentCard><ContentCardBody>
        <p className="py-6 text-center text-sm text-muted-foreground">No assignments yet.</p>
      </ContentCardBody></ContentCard>
    );
  }
  return (
    <ContentCard padded={false}>
      <ContentCardBody padded={false}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Project</TableHead><TableHead>Trade</TableHead>
              <TableHead>Status</TableHead><TableHead>Dates</TableHead>
              <TableHead className="text-right">Rate</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {assignments.map((a) => (
              <TableRow key={a.id}>
                <TableCell>
                  <Link href={`/dashboard/projects/${a.projectId}`} className="text-primary hover:underline">
                    {a.projectName ?? "Project"}
                  </Link>
                </TableCell>
                <TableCell className="text-xs">{a.trade}</TableCell>
                <TableCell>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${
                    a.status === "engaged" ? "bg-success/15 text-success" :
                    a.status === "completed" ? "bg-muted text-muted-foreground" :
                    a.status === "cancelled" ? "bg-destructive/15 text-destructive" :
                    "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                  }`}>{a.status}</span>
                </TableCell>
                <TableCell className="text-xs">{a.startDate ?? "—"} → {a.endDate ?? "—"}</TableCell>
                <TableCell className="text-right font-mono tabular-nums text-xs">
                  {a.agreedRateCents !== null ? `$${(a.agreedRateCents / 100).toFixed(2)}/${a.agreedUnit ?? "—"}` : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ContentCardBody>
    </ContentCard>
  );
}
