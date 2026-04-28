import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";
import { MilestonesPanel } from "../milestones-panel";
import type { Milestone } from "../milestone-dialogs";
import type { ProjectPhase } from "@/lib/project-execution/phases";

type DbMilestone = Omit<Milestone, "createdAt" | "updatedAt" | "signedOffAt"> & {
  createdAt: Date;
  updatedAt: Date;
  signedOffAt: Date | null;
};

export function MilestonesTab({
  projectId, currentPhase, milestones,
}: {
  projectId: string;
  currentPhase: ProjectPhase;
  milestones: DbMilestone[];
}) {
  const serialised: Milestone[] = milestones.map((m) => ({
    ...m,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
    signedOffAt: m.signedOffAt?.toISOString() ?? null,
  }));
  const complete = serialised.filter((m) => m.status === "completed").length;
  return (
    <ContentCard>
      <ContentCardHeader title="Milestones" subtitle={`${complete} of ${serialised.length} complete`} />
      <ContentCardBody>
        <MilestonesPanel projectId={projectId} currentPhase={currentPhase} milestones={serialised} />
      </ContentCardBody>
    </ContentCard>
  );
}
