import { and, asc, desc, eq } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import {
  projects, projectMilestones, projectPhaseTransitions,
  clients, events, quotes, contracts, invoices, users,
} from "@/lib/db/schema";

/**
 * Fetch a project plus every first-level related record needed by the
 * detail page: client, owner, supervisor, milestones, phase transitions,
 * linked quotes/contracts/invoices, and the last 50 events. One function
 * so the page component gets one round-trip.
 *
 * Split out of projects.ts to keep each query file under the 300-line cap.
 */
export async function getProjectWithRelations(firmId: string, projectId: string) {
  return withFirm(firmId, async (tx) => {
    const [project] = await tx
      .select({
        id: projects.id,
        name: projects.name,
        propertyAddress: projects.propertyAddress,
        clientId: projects.clientId,
        leadId: projects.leadId,
        status: projects.status,
        currentPhase: projects.currentPhase,
        startDate: projects.startDate,
        targetCompletionDate: projects.targetCompletionDate,
        actualCompletionDate: projects.actualCompletionDate,
        budgetTotalCents: projects.budgetTotalCents,
        statusOverrideReason: projects.statusOverrideReason,
        ownerUserId: projects.ownerUserId,
        siteSupervisorUserId: projects.siteSupervisorUserId,
        // Slice 3D.1.5
        propertyCategory: projects.propertyCategory,
        hdbSubtype: projects.hdbSubtype,
        hdbRoomType: projects.hdbRoomType,
        floorAreaSqft: projects.floorAreaSqft,
        floorLevel: projects.floorLevel,
        yearBuilt: projects.yearBuilt,
        tenure: projects.tenure,
        leaseRemainingYears: projects.leaseRemainingYears,
        mopStatus: projects.mopStatus,
        conservationStatus: projects.conservationStatus,
        strataManaged: projects.strataManaged,
        permitAdvisories: projects.permitAdvisories,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
      })
      .from(projects).where(eq(projects.id, projectId));
    if (!project) return null;

    const [client] = await tx.select().from(clients).where(eq(clients.id, project.clientId));
    const owner = project.ownerUserId
      ? (await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, project.ownerUserId)))[0] ?? null
      : null;
    const supervisor = project.siteSupervisorUserId
      ? (await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, project.siteSupervisorUserId)))[0] ?? null
      : null;

    const milestones = await tx.select().from(projectMilestones)
      .where(eq(projectMilestones.projectId, projectId))
      .orderBy(asc(projectMilestones.sortOrder), asc(projectMilestones.createdAt));

    const transitions = await tx.select({
      id: projectPhaseTransitions.id,
      fromPhase: projectPhaseTransitions.fromPhase,
      toPhase: projectPhaseTransitions.toPhase,
      transitionedAt: projectPhaseTransitions.transitionedAt,
      transitionedByUserId: projectPhaseTransitions.transitionedByUserId,
      byUserName: users.name,
      notes: projectPhaseTransitions.notes,
    }).from(projectPhaseTransitions)
      .leftJoin(users, eq(users.id, projectPhaseTransitions.transitionedByUserId))
      .where(eq(projectPhaseTransitions.projectId, projectId))
      .orderBy(desc(projectPhaseTransitions.transitionedAt));

    const relQuotes = await tx.select({
      id: quotes.id, version: quotes.version, status: quotes.status, totalCents: quotes.totalCents, createdAt: quotes.createdAt,
    }).from(quotes).where(eq(quotes.projectId, projectId)).orderBy(desc(quotes.createdAt));

    const relContracts = await tx.select({
      id: contracts.id, status: contracts.status, templateVersion: contracts.templateVersion,
      signedAt: contracts.signedAt, createdAt: contracts.createdAt,
    }).from(contracts)
      .innerJoin(quotes, eq(quotes.id, contracts.quoteId))
      .where(eq(quotes.projectId, projectId));

    const relInvoices = await tx.select({
      id: invoices.id, invoiceNumber: invoices.invoiceNumber, type: invoices.type,
      status: invoices.status, totalCents: invoices.totalCents, createdAt: invoices.createdAt,
    }).from(invoices).where(eq(invoices.projectId, projectId)).orderBy(desc(invoices.createdAt));

    const relEvents = await tx.select({
      id: events.id, name: events.name, subjectType: events.subjectType,
      subjectId: events.subjectId, occurredAt: events.occurredAt, payload: events.payload,
    }).from(events).where(and(
      eq(events.subjectType, "project"),
      eq(events.subjectId, projectId),
    )).orderBy(desc(events.occurredAt)).limit(50);

    return {
      project, client, owner, supervisor, milestones, transitions,
      quotes: relQuotes, contracts: relContracts, invoices: relInvoices, events: relEvents,
    };
  });
}
