import type { UserRole } from "@/lib/db/schema";

/**
 * Pure permission matrix. No DB calls. Consumed by both server actions
 * (via requirePermission) and UI gating (<PermissionGate>).
 *
 * Sentinels (project-scoped role markers):
 *   - `designer_if_owner` — caller must pass context.ownerId matching
 *     user.id. Used for operations where a designer can act on their own
 *     project but not others' (e.g., PROJECT_EDIT, PROJECT_TRANSITION_PHASE).
 *   - `supervisor_if_assigned` — caller must pass context.supervisorId
 *     matching user.id (i.e., projects.site_supervisor_user_id). Used for
 *     field-write operations the site supervisor performs on the projects
 *     they supervise (WORK_PERMIT_EDIT, TOUCHPOINT_MANAGE,
 *     DOCUMENT_VERSION_REPLACE — slice multi-role-audit / SS-C1, SS-C2,
 *     SS-H2).
 */

const DESIGNER_IF_OWNER = "designer_if_owner" as const;
const SUPERVISOR_IF_ASSIGNED = "supervisor_if_assigned" as const;
type RoleOrMarker = UserRole | typeof DESIGNER_IF_OWNER | typeof SUPERVISOR_IF_ASSIGNED;

export const PERMISSIONS = {
  // ── Quotes ─────────────────────────────────────────────────────────
  QUOTE_CREATE:                ["owner", "senior_designer", "designer"],
  QUOTE_EDIT_OWN:              ["owner", "senior_designer", "designer"],
  QUOTE_EDIT_ANY:              ["owner", "senior_designer"],
  QUOTE_SUBMIT_FOR_APPROVAL:   ["owner", "senior_designer", "designer"],
  QUOTE_APPROVE:               ["owner", "senior_designer"],
  QUOTE_SEND:                  ["owner", "senior_designer"],
  QUOTE_DELETE:                ["owner", "senior_designer"],

  // ── Projects ───────────────────────────────────────────────────────
  PROJECT_CREATE:              ["owner", "senior_designer"],
  PROJECT_VIEW_ALL:            ["owner", "senior_designer", "admin"],
  PROJECT_VIEW_ASSIGNED:       ["designer", "draftsperson", "site_supervisor", "contractor_external"],
  PROJECT_EDIT:                ["owner", "senior_designer", DESIGNER_IF_OWNER],
  PROJECT_TRANSITION_PHASE:    ["owner", "senior_designer", DESIGNER_IF_OWNER],
  PROJECT_UPLOAD_DAILY_LOG:    ["owner", "senior_designer", "designer", "site_supervisor", "contractor_external"],

  // ── Financials ─────────────────────────────────────────────────────
  FINANCIALS_VIEW_ALL:         ["owner", "senior_designer", "admin"],
  // FINANCIALS_VIEW_OWN_PROJECTS removed in slice multi-role-audit (A2):
  // dead code — replaced by FINANCIALS_OWN_PROJECTS in slice 3G-B.
  VARIATION_APPROVE:           ["owner", "senior_designer"],
  PAYMENT_RUN_CREATE:          ["owner", "admin"],
  PAYMENT_RUN_SUBMIT_APPROVAL: ["owner", "admin"],
  PAYMENT_RUN_APPROVE:         ["owner"],
  PAYMENT_RUN_EXECUTE:         ["owner", "admin"],
  INVOICE_EDIT:                ["owner", "admin"],
  INVOICE_CANCEL:              ["owner", "senior_designer", "admin"],

  // ── Library ────────────────────────────────────────────────────────
  LIBRARY_EDIT:                ["owner", "senior_designer", "admin"],
  LIBRARY_BULK_RATE_CHANGE:    ["owner", "senior_designer"],

  // ── Procurement ────────────────────────────────────────────────────
  VENDOR_MANAGE:               ["owner", "senior_designer", "admin"],
  PO_CREATE:                   ["owner", "senior_designer", "designer", "admin"],
  PO_APPROVE:                  ["owner", "senior_designer", "admin"],
  SUPPLIER_INVOICE_MATCH:      ["owner", "senior_designer", "admin"],

  // ── Compliance / Settings ──────────────────────────────────────────
  COMPLIANCE_WORKFLOWS:        ["owner", "senior_designer", "admin"],
  FIRM_SETTINGS_EDIT:          ["owner"],
  USER_MANAGE:                 ["owner"],
  TAGS_MANAGE:                 ["owner", "senior_designer", "admin"],

  // ── Clients ────────────────────────────────────────────────────────
  CLIENT_TIER_EDIT:            ["owner"],
  // CLIENT_VIEW_ALL gates the VIP / client-pipeline page (a
  // privileged-only roll-up view). Per-row client visibility is governed
  // by firms.visibility_model (default 'firm_open' — all firm members
  // see all clients). See lib/auth/visibility-policy.md.
  // CLIENT_VIEW_ASSIGNED was removed in slice multi-role-audit (B1) —
  // it was defined but never imported.
  CLIENT_VIEW_ALL:             ["owner", "senior_designer", "admin"],
  CLIENT_CREATE:               ["owner", "senior_designer", "admin"],
  LEAD_CREATE:                 ["owner", "senior_designer", "designer", "admin"],

  // ── Approvals ──────────────────────────────────────────────────────
  APPROVAL_VIEW_QUEUE:         ["owner", "senior_designer", "admin"],

  // ── Permits (slice 3D.1) ───────────────────────────────────────────
  PERMIT_VIEW:                 ["owner", "senior_designer", "designer", "admin", "draftsperson", "site_supervisor"],
  PERMIT_CREATE:               ["owner", "senior_designer", "admin"],
  PERMIT_EDIT_FORM:            ["owner", "senior_designer", "admin", DESIGNER_IF_OWNER],
  PERMIT_SUBMIT:               ["owner", "senior_designer", "admin"],
  PERMIT_RECORD_DECISION:      ["owner", "senior_designer", "admin"],
  PERMIT_OVERRIDE_GATE:        ["owner"],

  // ── Subcontractors (slice 3E) ──────────────────────────────────────
  SUBCONTRACTOR_VIEW:               ["owner", "senior_designer", "designer", "admin", "draftsperson", "site_supervisor"],
  SUBCONTRACTOR_CREATE:             ["owner", "senior_designer", "admin"],
  SUBCONTRACTOR_EDIT:               ["owner", "senior_designer", "admin"],
  SUBCONTRACTOR_BLACKLIST:          ["owner"],
  SUBCONTRACTOR_ASSIGN:             ["owner", "senior_designer", DESIGNER_IF_OWNER, "admin", "site_supervisor"],
  SUBCONTRACTOR_APPROVE_ASSIGNMENT: ["owner", "senior_designer"],
  SUBCONTRACTOR_RATE:               ["owner", "senior_designer", DESIGNER_IF_OWNER],
  SUBCONTRACTOR_RATE_CARD_EDIT:     ["owner", "senior_designer", "admin"],

  // ── CaseTrust disputes (slice 3D.2-A) ──────────────────────────────
  DISPUTE_VIEW:        ["owner", "senior_designer", "designer", "admin", "draftsperson", "site_supervisor"],
  DISPUTE_RAISE:       ["owner", "senior_designer", "admin", DESIGNER_IF_OWNER],
  DISPUTE_RESPOND:     ["owner", "senior_designer", "admin"],
  DISPUTE_ESCALATE:    ["owner"],
  DISPUTE_CLOSE:       ["owner", "senior_designer"],

  // ── Deposit protection (slice 3D.2-A) ──────────────────────────────
  DEPOSIT_RELEASE:     ["owner"],

  // ── Workplace safety incidents (slice 3D.2-A) ──────────────────────
  INCIDENT_REPORT:        ["owner", "senior_designer", "designer", "admin", "draftsperson", "site_supervisor"],
  INCIDENT_INVESTIGATE:   ["owner", "senior_designer", "site_supervisor"],
  INCIDENT_MOM_SUBMIT:    ["owner", "senior_designer", "admin"],

  // ── MOM work permits on workers (slice 3D.2-A) ─────────────────────
  WORK_PERMIT_VIEW:    ["owner", "senior_designer", "admin", "site_supervisor"],
  // Slice multi-role-audit / SS-C1: site_supervisor granted firm-wide
  // WORK_PERMIT_EDIT (workers belong to subcontractors, not projects, so
  // the per-project supervisor_if_assigned marker doesn't apply here —
  // documented in app/dashboard/subcontractors/[id]/_tabs/workers.tsx).
  WORK_PERMIT_EDIT:    ["owner", "senior_designer", "admin", "site_supervisor"],

  // ── File UX foundation (slice 3F-A) ────────────────────────────────
  DOCUMENT_FOLDER_MANAGE:    ["owner", "senior_designer", "admin"],
  // Slice multi-role-audit / SS-H2: site_supervisor can replace document
  // versions on the projects they supervise (supervisor_if_assigned).
  // Slice multi-role-audit / B2: draftsperson granted firm-wide
  // DOCUMENT_VERSION_REPLACE so they can revise drawings/specs (default
  // visibility model is firm_open; per-project scoping deferred until
  // designer_partitioned visibility is activated).
  DOCUMENT_VERSION_REPLACE:  ["owner", "senior_designer", DESIGNER_IF_OWNER, SUPERVISOR_IF_ASSIGNED, "admin", "draftsperson"],
  DOCUMENT_VERSION_RESTORE:  ["owner", "senior_designer", "admin"],

  // ── Financial intelligence (slice 3G Part B) ───────────────────────
  FINANCIALS_FULL_ACCESS:          ["owner"],
  FINANCIALS_OWN_PROJECTS:         ["owner", "senior_designer", "designer", "admin"],
  FINANCIALS_AR_AGING:             ["owner", "senior_designer", "admin"],
  FINANCIALS_DESIGNER_PERFORMANCE: ["owner"],
  FINANCIALS_CASHFLOW:             ["owner", "senior_designer", "admin"],
  FINANCIALS_CONCENTRATION:        ["owner", "senior_designer", "admin"],

  // ── Client lifecycle (slice 3H-A) ──────────────────────────────────
  CLIENT_TIER_OVERRIDE:            ["owner"],
  CLIENT_RELATIONSHIP_NOTES_VIEW:  ["owner", "senior_designer"],
  CLIENT_RELATIONSHIP_NOTES_EDIT:  ["owner", "senior_designer"],
  TOUCHPOINT_VIEW:                 ["owner", "senior_designer", "designer", "admin", "draftsperson", "site_supervisor"],
  // Slice multi-role-audit / SS-C2: site_supervisor can manage
  // touchpoints on projects they supervise (supervisor_if_assigned).
  TOUCHPOINT_MANAGE:               ["owner", "senior_designer", DESIGNER_IF_OWNER, SUPERVISOR_IF_ASSIGNED, "admin"],
  DLP_MANAGE:                      ["owner", "senior_designer", "admin"],
  DLP_CLOSE:                       ["owner"],
  DEFECT_RAISE:                    ["owner", "senior_designer", "designer", "admin", "draftsperson", "site_supervisor"],
  DEFECT_MANAGE:                   ["owner", "senior_designer", "admin", DESIGNER_IF_OWNER],
  DEFECT_CLOSE:                    ["owner", "senior_designer"],
  MAINTENANCE_CONTRACT_MANAGE:     ["owner", "senior_designer", "admin"],
  UPSELL_VIEW:                     ["owner", "senior_designer", DESIGNER_IF_OWNER],
  UPSELL_MANAGE:                   ["owner", "senior_designer", DESIGNER_IF_OWNER, "admin"],
  REFERRAL_VIEW:                   ["owner", "senior_designer", "admin"],
} as const satisfies Record<string, readonly RoleOrMarker[]>;

export type Permission = keyof typeof PERMISSIONS;

export type PermissionUser = { id: string; role: UserRole; isActive?: boolean };

export type PermissionContext = {
  /** Owner of the entity being acted on — for `designer_if_owner` checks. */
  ownerId?: string;
  /** Project id — used for role=site_supervisor / contractor_external project-scoped checks. */
  projectId?: string;
  /** Site supervisor user id of the project being acted on — for
   * `supervisor_if_assigned` checks. Caller looks up
   * projects.site_supervisor_user_id and passes it here. */
  supervisorId?: string;
};

export function hasPermission(
  user: PermissionUser,
  permission: Permission,
  context: PermissionContext = {},
): boolean {
  if (user.isActive === false) return false;
  const allow = PERMISSIONS[permission] as readonly RoleOrMarker[];
  if (allow.includes(user.role)) return true;
  if (allow.includes(DESIGNER_IF_OWNER) && user.role === "designer" && context.ownerId === user.id) return true;
  if (allow.includes(SUPERVISOR_IF_ASSIGNED) && user.role === "site_supervisor" && context.supervisorId === user.id) return true;
  return false;
}

export class PermissionError extends Error {
  readonly permission: Permission;
  readonly role: UserRole;
  constructor(permission: Permission, role: UserRole) {
    super(`Permission denied: ${permission} for role=${role}`);
    this.name = "PermissionError";
    this.permission = permission;
    this.role = role;
  }
}

export function requirePermission(
  user: PermissionUser,
  permission: Permission,
  context: PermissionContext = {},
): void {
  if (!hasPermission(user, permission, context)) {
    throw new PermissionError(permission, user.role);
  }
}

/** Convenience for role-based checks that aren't in the matrix. */
export function isPrivileged(role: UserRole): boolean {
  return role === "owner" || role === "senior_designer" || role === "admin";
}
