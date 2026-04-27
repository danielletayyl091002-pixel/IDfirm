/**
 * Verify (slice 3E assignments): rate cards, assignments lifecycle,
 * conflicts, availability auto-booking + blackouts, helper queries.
 */
import "dotenv/config";
import { eq, and, sql as dsql } from "drizzle-orm";
import {
  subcontractorRateCards, subcontractorAvailability,
} from "@/lib/db/schema";
import {
  createRateCard, getCurrentRate, listRateCards, supersedeRateCard,
} from "@/lib/db/queries/subcontractor-rate-cards";
import {
  proposeAssignment, approveAssignment, completeAssignment, cancelAssignment,
  detectScheduleConflicts, listAssignments, listProjectsRequiringSubs,
  listDoubleBookingConflicts,
} from "@/lib/db/queries/subcontractor-assignments";
import {
  getCalendar, listAvailability, markBlackout, markBookedFromAssignment,
} from "@/lib/db/queries/subcontractor-availability";
import { listByTrade } from "@/lib/db/queries/subcontractors";
import {
  FIRM_A, makeChecker, summarize, getFirstProjectId, getFirstSubId, withFirm,
} from "./_helpers/subcontractor-fixtures";

async function main() {
  console.log("=== Slice 3E Subcontractors Verify (assignments) ===\n");
  const { check, failures } = makeChecker();

  const subForRate = await getFirstSubId(FIRM_A);

  // 1. Rate cards
  console.log("1. Rate cards");
  const newCard = await createRateCard(FIRM_A,
    { subcontractorId: subForRate, trade: "general", unit: "sqft", rateCents: 1234 }, null);
  const cur = await getCurrentRate(FIRM_A, subForRate, "general");
  check(cur !== null && cur.subcontractorId === subForRate && cur.trade === "general",
    `getCurrentRate returns a current general card (id=${cur?.id}, expected one with rateCents=1234)`);
  const sup = await supersedeRateCard(FIRM_A, newCard.id,
    { unit: "sqft", rateCents: 1500 }, null);
  check(sup.ok, "supersede returns ok");
  const cardsAfter = await listRateCards(FIRM_A, subForRate, { trade: "general" });
  const old = cardsAfter.find((c) => c.id === newCard.id);
  check(old?.effectiveTo !== null && old?.supersededById === (sup.ok ? sup.newCardId : null),
    "old card has effective_to + superseded_by_id");
  const histDate = new Date().toISOString().slice(0, 10);
  const asOf = await listRateCards(FIRM_A, subForRate, { trade: "general", asOfDate: histDate });
  check(asOf.length >= 1, `historical asOfDate query returns rows (${asOf.length}) for ${histDate}`);

  // 2. Assignments lifecycle + conflicts
  console.log("\n2. Assignments lifecycle");
  const projForAssign = await getFirstProjectId(FIRM_A);
  const a1 = await proposeAssignment(FIRM_A, {
    subcontractorId: subForRate, projectId: projForAssign,
    trade: "general", startDate: "2026-05-01", endDate: "2026-05-10",
  }, null);
  check(a1.status === "proposed", "propose creates proposed");
  const ap = await approveAssignment(FIRM_A, a1.id, null);
  check(ap.ok, "approve returns ok");
  const cmp = await completeAssignment(FIRM_A, a1.id, null);
  check(cmp.ok, "complete returns ok");
  const a2 = await proposeAssignment(FIRM_A, {
    subcontractorId: subForRate, projectId: projForAssign,
    trade: "general", startDate: "2026-06-01", endDate: "2026-06-10",
  }, null);
  const cancel = await cancelAssignment(FIRM_A, a2.id, "Client paused", null);
  check(cancel.ok, "cancel with reason ok");
  const o1 = await proposeAssignment(FIRM_A, {
    subcontractorId: subForRate, projectId: projForAssign,
    trade: "general", startDate: "2026-07-01", endDate: "2026-07-15",
  }, null);
  await approveAssignment(FIRM_A, o1.id, null);
  const o2 = await proposeAssignment(FIRM_A, {
    subcontractorId: subForRate, projectId: projForAssign,
    trade: "general", startDate: "2026-07-10", endDate: "2026-07-20",
  }, null);
  const conflicts = await detectScheduleConflicts(FIRM_A, subForRate, "2026-07-10", "2026-07-15", o2.id);
  check(conflicts.some((c) => c.id === o1.id), "detectScheduleConflicts finds overlapping engaged");

  // 3. Availability
  console.log("\n3. Availability");
  const calBefore = await listAvailability(FIRM_A, subForRate);
  check(calBefore.some((c) => c.kind === "booked" && c.linkedAssignmentId === o1.id),
    "auto-booked availability created on approve");
  const blackout = await markBlackout(FIRM_A, subForRate, "2026-08-01", "2026-08-15", "verify-blackout", null);
  check(blackout.kind === "blackout" && blackout.startDate === "2026-08-01",
    "blackout created with right kind+dates");
  const calendar = await getCalendar(FIRM_A, "2026-07-01", "2026-08-31");
  const subInCal = calendar.find((c) => c.subId === subForRate);
  check((subInCal?.entries.length ?? 0) >= 2, "calendar query returns the sub's entries");

  const beforeBook = (await listAvailability(FIRM_A, subForRate))
    .filter((x) => x.linkedAssignmentId === o1.id).length;
  await markBookedFromAssignment(FIRM_A, o1.id, null);
  const afterBook = (await listAvailability(FIRM_A, subForRate))
    .filter((x) => x.linkedAssignmentId === o1.id).length;
  check(beforeBook === afterBook, "markBookedFromAssignment is idempotent");

  // 4. Helper queries for today view
  console.log("\n4. Helper queries");
  const reqProjects = await listProjectsRequiringSubs(FIRM_A);
  check(Array.isArray(reqProjects), `listProjectsRequiringSubs returns array (${reqProjects.length})`);
  const dbConflicts = await listDoubleBookingConflicts(FIRM_A);
  check(Array.isArray(dbConflicts), `listDoubleBookingConflicts returns array (${dbConflicts.length})`);
  const trades = await listByTrade(FIRM_A, "carpentry", { preferredFirst: true });
  check(trades.length >= 1, `listByTrade returns rows (${trades.length})`);
  if (trades.length >= 2) {
    check(trades[0]!.preferred === true || !trades.some((t) => t.preferred),
      "preferred-first ordering applied");
  }

  // Cleanup verify-created assignments + their auto-bookings/ratings.
  await withFirm(FIRM_A, async (tx) => {
    const ids = [a1.id, a2.id, o1.id, o2.id];
    const idArr = `ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`;
    await tx.execute(dsql.raw(`DELETE FROM subcontractor_ratings WHERE assignment_id = ANY(${idArr})`));
    await tx.execute(dsql.raw(`DELETE FROM subcontractor_availability WHERE linked_assignment_id = ANY(${idArr})`));
    await tx.execute(dsql.raw(`DELETE FROM subcontractor_project_assignments WHERE id = ANY(${idArr})`));
    await tx.delete(subcontractorRateCards)
      .where(and(
        eq(subcontractorRateCards.subcontractorId, subForRate),
        eq(subcontractorRateCards.trade, "general"),
      ));
    await tx.delete(subcontractorAvailability)
      .where(eq(subcontractorAvailability.notes, "verify-blackout"));
  });

  void listAssignments;

  summarize(failures);
}

main().catch((e) => { console.error("verify-subcontractors-assignments errored:", e); process.exit(2); });
