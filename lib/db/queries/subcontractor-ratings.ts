import { desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  events, subcontractorRatings, subcontractorProjectAssignments,
} from "@/lib/db/schema";
import { refreshSubcontractorMetrics } from "./subcontractor-metrics";

export type RatingRow = {
  id: string;
  subcontractorId: string;
  assignmentId: string;
  ratedByUserId: string | null;
  rating: number;
  onTime: boolean | null;
  quality: number | null;
  communication: number | null;
  disputeFlagged: boolean;
  comments: string | null;
  createdAt: string;
};

function toRow(r: typeof subcontractorRatings.$inferSelect): RatingRow {
  return {
    id: r.id,
    subcontractorId: r.subcontractorId,
    assignmentId: r.assignmentId,
    ratedByUserId: r.ratedByUserId,
    rating: r.rating,
    onTime: r.onTime,
    quality: r.quality,
    communication: r.communication,
    disputeFlagged: r.disputeFlagged,
    comments: r.comments,
    createdAt: r.createdAt.toISOString(),
  };
}

export async function listRatings(firmId: string, subId: string): Promise<RatingRow[]> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select().from(subcontractorRatings)
      .where(eq(subcontractorRatings.subcontractorId, subId))
      .orderBy(desc(subcontractorRatings.createdAt));
    return rows.map(toRow);
  });
}

export type RateAssignmentInput = {
  assignmentId: string;
  stars: number; // 1..5
  onTime?: boolean | null;
  qualityAcceptable?: boolean | null;
  comments?: string | null;
};

/**
 * Rate an assignment. UNIQUE (firm_id, assignment_id) — duplicate inserts
 * raise. Caller may call updateRating (TODO) to amend an existing one.
 * Triggers metrics refresh post-commit.
 */
export async function rateAssignment(
  firmId: string, input: RateAssignmentInput, ratedByUserId: string,
): Promise<{ ok: true; ratingId: string; subId: string } | { ok: false; error: string }> {
  if (input.stars < 1 || input.stars > 5) return { ok: false, error: "stars_out_of_range" };
  const result = await withFirm(firmId, async (tx) => {
    const [a] = await tx.select().from(subcontractorProjectAssignments)
      .where(eq(subcontractorProjectAssignments.id, input.assignmentId));
    if (!a) return { ok: false as const, error: "assignment_not_found" };
    // Map qualityAcceptable boolean → quality int for now (true=4, false=2, null=null).
    const qualityInt = input.qualityAcceptable === true ? 4
      : input.qualityAcceptable === false ? 2 : null;
    const [r] = await tx.insert(subcontractorRatings).values({
      firmId,
      subcontractorId: a.subcontractorId,
      assignmentId: input.assignmentId,
      ratedByUserId,
      rating: input.stars,
      onTime: input.onTime ?? null,
      quality: qualityInt,
      comments: input.comments ?? null,
    }).returning({ id: subcontractorRatings.id });
    await tx.insert(events).values({
      firmId, name: "subcontractor.rated", subjectType: "subcontractor",
      subjectId: a.subcontractorId, actorUserId: ratedByUserId,
      payload: { assignmentId: input.assignmentId, stars: input.stars },
    });
    return { ok: true as const, ratingId: r!.id, subId: a.subcontractorId };
  });
  if (result.ok) {
    await refreshSubcontractorMetrics(firmId, result.subId);
  }
  return result;
}
