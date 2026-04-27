/**
 * Pure phase-progression logic. No DB, no I/O. Imported from both server
 * and client code — safe.
 *
 * Phases model the real sequence of an SG ID-firm residential project:
 *
 *   briefing           → client scope captured
 *   design_concept     → mood boards + 3D previews
 *   design_development → detailed drawings + material selection
 *   permit_submission  → submitting renovation permit (HDB/condo/URA)
 *   demolition         → site tear-out
 *   carpentry          → built-ins
 *   tiling_flooring    → floor + wall finishes
 *   plumbing           → bathrooms + kitchen wet works
 *   electrical         → rewiring + fixtures
 *   painting           → interior paint + touch-ups
 *   finishing          → fit-outs
 *   installation       → appliances + furniture
 *   handover           → client walkthrough + defect list
 *   defect_liability   → warranty window
 *   closed             → terminal state
 *
 * Trades (tiling → electrical → painting) CAN overlap in the real world;
 * `canTransitionTo` only enforces the hard gates: no trade work before
 * permit approved, no handover without having been in finishing, etc.
 */

export const PROJECT_PHASES = [
  "briefing",
  "design_concept",
  "design_development",
  "permit_submission",
  "demolition",
  "carpentry",
  "tiling_flooring",
  "plumbing",
  "electrical",
  "painting",
  "finishing",
  "installation",
  "handover",
  "defect_liability",
  "closed",
] as const;
export type ProjectPhase = (typeof PROJECT_PHASES)[number];

export const PHASE_LABELS: Record<ProjectPhase, string> = {
  briefing: "Briefing",
  design_concept: "Design concept",
  design_development: "Design development",
  permit_submission: "Permit submission",
  demolition: "Demolition",
  carpentry: "Carpentry",
  tiling_flooring: "Tiling & flooring",
  plumbing: "Plumbing",
  electrical: "Electrical",
  painting: "Painting",
  finishing: "Finishing",
  installation: "Installation",
  handover: "Handover",
  defect_liability: "Defect liability",
  closed: "Closed",
};

export const PHASE_GROUPS: Record<"design" | "permit" | "construction" | "completion", ProjectPhase[]> = {
  design: ["briefing", "design_concept", "design_development"],
  permit: ["permit_submission"],
  construction: ["demolition", "carpentry", "tiling_flooring", "plumbing", "electrical", "painting", "finishing", "installation"],
  completion: ["handover", "defect_liability", "closed"],
};

/** Index in PROJECT_PHASES. -1 if unknown (defensive). */
export function phaseIndex(p: ProjectPhase): number {
  return PROJECT_PHASES.indexOf(p);
}

export function getNextPhase(current: ProjectPhase): ProjectPhase | null {
  const i = phaseIndex(current);
  if (i < 0 || i >= PROJECT_PHASES.length - 1) return null;
  return PROJECT_PHASES[i + 1]!;
}

export function getPreviousPhase(current: ProjectPhase): ProjectPhase | null {
  const i = phaseIndex(current);
  if (i <= 0) return null;
  return PROJECT_PHASES[i - 1]!;
}

/**
 * Transition gates. We allow forward progression to any phase within
 * normal flow, and explicit short-circuits (cancel → closed).
 *
 * Hard rules:
 *   • Cannot transition to same phase.
 *   • Cannot go backward from closed.
 *   • Cannot skip permit_submission before any construction phase
 *     (demolition onward) — permit has to be filed first.
 *   • Cannot reach handover without having progressed past installation.
 *   • Any non-closed phase can jump directly to closed (cancellation).
 */
/**
 * Optional permit-state context — pure function stays DB-free, but callers
 * (server actions) supply blockingPermits computed via
 * lib/db/queries/permits#getBlockingPermitsForProject so the gate fires.
 */
export type PhaseTransitionContext = {
  blockingPermits?: Array<{ id: string; permitType: string; status: string }>;
  override?: { reason: string };
};

export function canTransitionTo(
  from: ProjectPhase,
  to: ProjectPhase,
  ctx: PhaseTransitionContext = {},
): { ok: true } | { ok: false; reason: string; blockingPermits?: Array<{ id: string; permitType: string; status: string }> } {
  if (from === to) return { ok: false, reason: "already_in_phase" };
  if (from === "closed") return { ok: false, reason: "closed_projects_are_terminal" };
  if (to === "closed") return { ok: true };

  const fromI = phaseIndex(from);
  const toI = phaseIndex(to);
  if (fromI < 0 || toI < 0) return { ok: false, reason: "unknown_phase" };

  // Allow backward moves (occasionally designer has to revisit design_development
  // after demolition surprise) BUT warn on non-adjacent backward jumps.
  // Enforce only the critical gates below.

  const permitI = phaseIndex("permit_submission");
  const demolitionI = phaseIndex("demolition");
  const installationI = phaseIndex("installation");
  const handoverI = phaseIndex("handover");

  // Construction phases (demolition onward) require permit_submission or later.
  if (toI >= demolitionI && fromI < permitI) {
    return { ok: false, reason: "construction_requires_permit_phase_first" };
  }

  // Permits gate: cannot enter demolition (or beyond) while any permit is in
  // a blocking status (required_not_started / rejected) — unless the caller
  // provided an explicit override (their permission was checked upstream).
  if (toI >= demolitionI && (ctx.blockingPermits?.length ?? 0) > 0) {
    if (!ctx.override?.reason || ctx.override.reason.trim().length === 0) {
      return {
        ok: false,
        reason: "permits_blocking",
        blockingPermits: ctx.blockingPermits,
      };
    }
  }

  // Handover requires having been at or past installation.
  if (to === "handover" && fromI < installationI) {
    return { ok: false, reason: "handover_requires_installation_first" };
  }

  // Defect liability only makes sense after handover.
  if (to === "defect_liability" && fromI < handoverI) {
    return { ok: false, reason: "defect_liability_requires_handover_first" };
  }

  return { ok: true };
}

/**
 * Canonical milestone templates auto-inserted when a project first enters
 * each phase. Keep in sync with the backfill INSERT in migration 0012.
 */
export type MilestoneTemplate = {
  title: string;
  milestoneType: "phase_start" | "phase_complete" | "client_signoff" | "permit_filed" | "permit_approved" | "delivery" | "inspection" | "payment_due" | "custom";
  requiresClientSignoff: boolean;
  sortOrder: number;
};

export function defaultMilestonesForPhase(phase: ProjectPhase): MilestoneTemplate[] {
  const start: MilestoneTemplate = { title: `${PHASE_LABELS[phase]} started`, milestoneType: "phase_start", requiresClientSignoff: false, sortOrder: 0 };
  const complete: MilestoneTemplate = { title: `${PHASE_LABELS[phase]} complete`, milestoneType: "phase_complete", requiresClientSignoff: false, sortOrder: 100 };

  switch (phase) {
    case "briefing":
      return [start, complete];
    case "design_concept":
      return [
        start,
        { title: "Mood board shared with client", milestoneType: "custom", requiresClientSignoff: false, sortOrder: 20 },
        { title: "Design concept approved", milestoneType: "client_signoff", requiresClientSignoff: true, sortOrder: 50 },
        complete,
      ];
    case "design_development":
      return [
        start,
        { title: "Detailed drawings ready", milestoneType: "custom", requiresClientSignoff: false, sortOrder: 20 },
        { title: "Material selections finalised", milestoneType: "client_signoff", requiresClientSignoff: true, sortOrder: 50 },
        complete,
      ];
    case "permit_submission":
      return [
        start,
        { title: "Permit filed", milestoneType: "permit_filed", requiresClientSignoff: false, sortOrder: 20 },
        { title: "Permit approved", milestoneType: "permit_approved", requiresClientSignoff: false, sortOrder: 50 },
        complete,
      ];
    case "demolition":
    case "carpentry":
    case "tiling_flooring":
    case "plumbing":
    case "electrical":
    case "painting":
    case "finishing":
      return [
        start,
        { title: "On-site inspection", milestoneType: "inspection", requiresClientSignoff: false, sortOrder: 50 },
        complete,
      ];
    case "installation":
      return [
        start,
        { title: "Appliances delivered", milestoneType: "delivery", requiresClientSignoff: false, sortOrder: 30 },
        { title: "Furniture installed", milestoneType: "delivery", requiresClientSignoff: false, sortOrder: 60 },
        complete,
      ];
    case "handover":
      return [
        start,
        { title: "Client walkthrough", milestoneType: "inspection", requiresClientSignoff: false, sortOrder: 20 },
        { title: "Defect list captured", milestoneType: "custom", requiresClientSignoff: false, sortOrder: 40 },
        { title: "Handover signed", milestoneType: "client_signoff", requiresClientSignoff: true, sortOrder: 60 },
        complete,
      ];
    case "defect_liability":
      return [
        start,
        { title: "Defects rectified", milestoneType: "custom", requiresClientSignoff: false, sortOrder: 30 },
        complete,
      ];
    case "closed":
      return [{ title: "Project closed", milestoneType: "phase_complete", requiresClientSignoff: false, sortOrder: 0 }];
  }
}

export function phaseProgress(current: ProjectPhase): number {
  const i = phaseIndex(current);
  if (i < 0) return 0;
  return Math.round((i / (PROJECT_PHASES.length - 1)) * 100);
}
