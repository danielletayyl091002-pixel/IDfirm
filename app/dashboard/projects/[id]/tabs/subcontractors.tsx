import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { listAssignments, detectScheduleConflicts } from "@/lib/db/queries/subcontractor-assignments";
import { listByTrade } from "@/lib/db/queries/subcontractors";
import type { Trade } from "@/lib/db/schema";
import { SubcontractorsPanel } from "../subcontractors-panel";

const TRADES_ALL: Trade[] = [
  "carpentry","tiling","painting","electrical","plumbing",
  "ceiling_partition","glasswork","aircon_mep","general","specialist",
];

export async function SubcontractorsTab({
  firmId, projectId, projectStart, projectEnd, canAssign, canApprove,
}: {
  firmId: string;
  projectId: string;
  projectStart: string | null;
  projectEnd: string | null;
  canAssign: boolean;
  canApprove: boolean;
}) {
  const assignments = await listAssignments(firmId, { projectId });

  const candidatesByTrade: Record<string, Awaited<ReturnType<typeof listByTrade>>> = {};
  if (canAssign) {
    await Promise.all(TRADES_ALL.map(async (t) => {
      candidatesByTrade[t] = await listByTrade(firmId, t, { preferredFirst: true });
    }));
  }

  const conflictsByAssignment: Record<string, string[]> = {};
  if (projectStart && projectEnd) {
    for (const a of assignments) {
      if (a.status !== "proposed" && a.status !== "engaged") continue;
      const startD = a.startDate ?? projectStart;
      const endD = a.endDate ?? projectEnd;
      const cs = await detectScheduleConflicts(firmId, a.subcontractorId, startD, endD, a.id);
      if (cs.length > 0) {
        conflictsByAssignment[a.id] = cs.map(
          (c) => `${c.projectName ?? "Project"} (${c.startDate}→${c.endDate}, ${c.status})`,
        );
      }
    }
  }

  return (
    <ContentCard>
      <ContentCardHeader
        title="Subcontractors"
        subtitle={`${assignments.length} assignment${assignments.length === 1 ? "" : "s"}`}
      />
      <ContentCardBody>
        <SubcontractorsPanel
          projectId={projectId}
          projectStartDate={projectStart}
          projectEndDate={projectEnd}
          assignments={assignments}
          candidatesByTrade={candidatesByTrade}
          conflicts={conflictsByAssignment}
          canAssign={canAssign}
          canApprove={canApprove}
        />
      </ContentCardBody>
    </ContentCard>
  );
}
