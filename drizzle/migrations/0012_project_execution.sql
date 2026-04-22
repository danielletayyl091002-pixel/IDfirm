-- 0012_project_execution.sql
-- Project Execution Layer: projects become the operational center.
--   • New enums for phases, milestone status, milestone type
--   • Extends `projects` with phase, dates, budget, assignment, override reason
--   • New tables: project_milestones (track work units per phase),
--                 project_phase_transitions (immutable audit trail)
--   • RLS on new tables matches the firm-scoped pattern from 0000_init.sql
--   • Backfill: every existing project gets current_phase='briefing' and the
--     default milestone set, so no existing row is broken.
--
-- Rollback strategy: these tables and columns are additive — drop the two
-- new tables and the new columns on projects to revert. `project_status`
-- enum is unchanged (already had active/on_hold/completed/cancelled).

-- ─── Enums ─────────────────────────────────────────────────────────────────
CREATE TYPE project_phase AS ENUM (
  'briefing', 'design_concept', 'design_development', 'permit_submission',
  'demolition', 'carpentry', 'tiling_flooring', 'plumbing', 'electrical',
  'painting', 'finishing', 'installation', 'handover', 'defect_liability',
  'closed'
);

CREATE TYPE milestone_status AS ENUM ('pending', 'in_progress', 'completed', 'blocked', 'skipped');

CREATE TYPE milestone_type AS ENUM (
  'phase_start', 'phase_complete', 'client_signoff', 'permit_filed',
  'permit_approved', 'delivery', 'inspection', 'payment_due', 'custom'
);

-- ─── Projects extensions ───────────────────────────────────────────────────
ALTER TABLE projects
  ADD COLUMN current_phase            project_phase NOT NULL DEFAULT 'briefing',
  ADD COLUMN start_date               date,
  ADD COLUMN target_completion_date   date,
  ADD COLUMN actual_completion_date   date,
  ADD COLUMN budget_total_cents       bigint NOT NULL DEFAULT 0,
  ADD COLUMN status_override_reason   text,
  ADD COLUMN owner_user_id            uuid,
  ADD COLUMN site_supervisor_user_id  uuid;

-- Composite FKs for the new user references — enforce firm-scoped integrity.
ALTER TABLE projects ADD CONSTRAINT projects_owner_firm_fkey
  FOREIGN KEY (owner_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;
ALTER TABLE projects ADD CONSTRAINT projects_supervisor_firm_fkey
  FOREIGN KEY (site_supervisor_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

CREATE INDEX projects_current_phase_idx       ON projects(firm_id, current_phase);
CREATE INDEX projects_owner_idx               ON projects(firm_id, owner_user_id) WHERE owner_user_id IS NOT NULL;
CREATE INDEX projects_target_completion_idx   ON projects(firm_id, target_completion_date) WHERE target_completion_date IS NOT NULL;

-- ─── project_milestones ───────────────────────────────────────────────────
CREATE TABLE project_milestones (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                  uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id               uuid NOT NULL,
  phase                    project_phase NOT NULL,
  milestone_type           milestone_type NOT NULL DEFAULT 'custom',
  title                    text NOT NULL,
  description              text,
  target_date              date,
  completed_date           date,
  status                   milestone_status NOT NULL DEFAULT 'pending',
  requires_client_signoff  boolean NOT NULL DEFAULT false,
  signed_off_at            timestamptz,
  signed_off_by_name       text,
  assigned_to_user_id      uuid,
  sort_order               integer NOT NULL DEFAULT 0,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  -- Integrity: signoff fields only populated when requires_client_signoff=true
  -- AND status=completed.
  CONSTRAINT milestone_signoff_invariant CHECK (
    (requires_client_signoff = false AND signed_off_at IS NULL)
    OR (requires_client_signoff = true)
  ),
  CONSTRAINT milestone_signoff_needs_completed CHECK (
    signed_off_at IS NULL OR status = 'completed'
  ),
  CONSTRAINT milestone_completed_has_date CHECK (
    status <> 'completed' OR completed_date IS NOT NULL
  )
);
ALTER TABLE project_milestones ADD CONSTRAINT project_milestones_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE project_milestones ADD CONSTRAINT project_milestones_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE project_milestones ADD CONSTRAINT project_milestones_assigned_firm_fkey
  FOREIGN KEY (assigned_to_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

CREATE INDEX project_milestones_project_idx  ON project_milestones(firm_id, project_id, sort_order);
CREATE INDEX project_milestones_phase_idx    ON project_milestones(firm_id, project_id, phase);
CREATE INDEX project_milestones_due_idx      ON project_milestones(firm_id, target_date) WHERE status IN ('pending', 'in_progress');

ALTER TABLE project_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_milestones FORCE ROW LEVEL SECURITY;
CREATE POLICY project_milestones_select ON project_milestones FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY project_milestones_insert ON project_milestones FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY project_milestones_update ON project_milestones FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY project_milestones_delete ON project_milestones FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON project_milestones TO id_ops_app;

-- ─── project_phase_transitions ────────────────────────────────────────────
-- Append-only audit trail. No UPDATE policy is granted at the app-role level
-- (RLS UPDATE is still defined to satisfy the shape, but the grant is read +
-- insert only, so the app can never mutate history).
CREATE TABLE project_phase_transitions (
  id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                    uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id                 uuid NOT NULL,
  from_phase                 project_phase,
  to_phase                   project_phase NOT NULL,
  transitioned_at            timestamptz NOT NULL DEFAULT now(),
  transitioned_by_user_id    uuid NOT NULL,
  notes                      text,
  CONSTRAINT phase_transition_from_differs_to CHECK (from_phase IS NULL OR from_phase <> to_phase)
);
ALTER TABLE project_phase_transitions ADD CONSTRAINT project_phase_transitions_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE project_phase_transitions ADD CONSTRAINT project_phase_transitions_user_firm_fkey
  FOREIGN KEY (transitioned_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE RESTRICT;

CREATE INDEX project_phase_transitions_project_idx ON project_phase_transitions(firm_id, project_id, transitioned_at DESC);

ALTER TABLE project_phase_transitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_phase_transitions FORCE ROW LEVEL SECURITY;
CREATE POLICY ppt_select ON project_phase_transitions FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY ppt_insert ON project_phase_transitions FOR INSERT WITH CHECK (firm_id = current_firm_id());
-- No UPDATE / DELETE policies — history is append-only. Grant reflects that.
GRANT SELECT, INSERT ON project_phase_transitions TO id_ops_app;

-- ─── Backfill: default milestones for every existing project ──────────────
-- Briefing is the starting phase. We create the canonical briefing + design
-- milestones so even projects created before this migration have a
-- meaningful milestone list when viewed in the new UI.
-- The default set here is a subset of defaultMilestonesForPhase() in
-- lib/project-execution/phases.ts; keep in sync if the canonical set changes.
INSERT INTO project_milestones (firm_id, project_id, phase, milestone_type, title, sort_order)
SELECT p.firm_id, p.id, 'briefing'::project_phase,       'phase_start'::milestone_type,    'Briefing started',        0  FROM projects p
UNION ALL
SELECT p.firm_id, p.id, 'briefing'::project_phase,       'phase_complete'::milestone_type, 'Briefing complete',       10 FROM projects p
UNION ALL
SELECT p.firm_id, p.id, 'design_concept'::project_phase, 'client_signoff'::milestone_type, 'Design concept approved', 20 FROM projects p;

-- Briefing milestones get requires_client_signoff on the concept-approval row.
UPDATE project_milestones SET requires_client_signoff = true
  WHERE milestone_type = 'client_signoff';
