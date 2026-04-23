-- 0015_roles_permissions_approvals.sql
-- Phase 3B foundation. Expands user_role from 3 → 7 values, extends users
-- with audit/activity columns, introduces the approvals workflow table,
-- adds pending_approval + approved quote statuses, multi-designer project
-- assignment arrays, and a contractor_project_access table for
-- role=contractor_external.
--
-- Enum swap strategy for user_role: create _new, add column, backfill,
-- drop old column, rename. `owner`, `designer`, `admin` overlap by name
-- so ::text::new_enum cast works for existing rows.

-- ─── user_role enum swap ────────────────────────────────────────────────
CREATE TYPE user_role_new AS ENUM (
  'owner','senior_designer','designer','admin','draftsperson','site_supervisor','contractor_external'
);

ALTER TABLE users ADD COLUMN new_role user_role_new;
-- Backfill: the three original role values round-trip. Future inserts
-- use new_role directly.
UPDATE users SET new_role = role::text::user_role_new;
ALTER TABLE users ALTER COLUMN new_role SET NOT NULL;
ALTER TABLE users ALTER COLUMN new_role SET DEFAULT 'designer';

-- Drop old column + enum, rename.
ALTER TABLE users DROP COLUMN role;
ALTER TABLE users RENAME COLUMN new_role TO role;
DROP TYPE user_role;
ALTER TYPE user_role_new RENAME TO user_role;

-- ─── users extensions ───────────────────────────────────────────────────
ALTER TABLE users
  ADD COLUMN invited_by_user_id  uuid,
  ADD COLUMN invited_at          timestamptz,
  ADD COLUMN last_active_at      timestamptz,
  ADD COLUMN is_active           boolean NOT NULL DEFAULT true,
  ADD COLUMN external_firm_name  text;

ALTER TABLE users ADD CONSTRAINT users_invited_by_firm_fkey
  FOREIGN KEY (invited_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

CREATE INDEX users_active_idx ON users(firm_id, is_active) WHERE is_active = true;

-- ─── quote_status: add pending_approval + approved ──────────────────────
-- Postgres allows ALTER TYPE ... ADD VALUE since 9.1.
ALTER TYPE quote_status ADD VALUE IF NOT EXISTS 'pending_approval' AFTER 'draft';
ALTER TYPE quote_status ADD VALUE IF NOT EXISTS 'approved' AFTER 'pending_approval';

-- ─── approvals ──────────────────────────────────────────────────────────
CREATE TABLE approvals (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                 uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  entity_type             text NOT NULL CHECK (entity_type IN (
    'quote','variation','payment_run',
    'library_material_rate_change','library_labor_rate_change','client_tier_change'
  )),
  entity_id               uuid NOT NULL,
  requested_by_user_id    uuid NOT NULL,
  requested_at            timestamptz NOT NULL DEFAULT now(),
  reviewer_user_id        uuid,
  reviewed_at             timestamptz,
  status                  text NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending','approved','rejected','cancelled')),
  rejection_reason        text CHECK (rejection_reason IS NULL OR length(rejection_reason) <= 2000),
  approval_context        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  -- reviewer + reviewed_at land together; both null or both set.
  CONSTRAINT approvals_review_pairing CHECK (
    (reviewer_user_id IS NULL AND reviewed_at IS NULL)
    OR (reviewer_user_id IS NOT NULL AND reviewed_at IS NOT NULL)
  ),
  -- rejection_reason populated only when status='rejected'.
  CONSTRAINT approvals_reason_pairing CHECK (
    (rejection_reason IS NULL) OR status = 'rejected'
  )
);
ALTER TABLE approvals ADD CONSTRAINT approvals_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE approvals ADD CONSTRAINT approvals_requester_firm_fkey
  FOREIGN KEY (requested_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE RESTRICT;
ALTER TABLE approvals ADD CONSTRAINT approvals_reviewer_firm_fkey
  FOREIGN KEY (reviewer_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

CREATE INDEX approvals_queue_idx      ON approvals(firm_id, status, requested_at DESC);
CREATE INDEX approvals_reviewer_idx   ON approvals(firm_id, reviewer_user_id, status) WHERE reviewer_user_id IS NOT NULL;
CREATE INDEX approvals_requester_idx  ON approvals(firm_id, requested_by_user_id, status);
CREATE INDEX approvals_entity_idx     ON approvals(firm_id, entity_type, entity_id);

ALTER TABLE approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE approvals FORCE ROW LEVEL SECURITY;
CREATE POLICY approvals_select ON approvals FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY approvals_insert ON approvals FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY approvals_update ON approvals FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
-- No DELETE policy — approval history is append-only; cancel via status.
GRANT SELECT, INSERT, UPDATE ON approvals TO id_ops_app;

-- ─── projects: multi-designer assignment + access list ─────────────────
ALTER TABLE projects
  ADD COLUMN assigned_designer_user_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  ADD COLUMN project_access_list        uuid[] NOT NULL DEFAULT ARRAY[]::uuid[];

-- ─── contractor_project_access ─────────────────────────────────────────
CREATE TABLE contractor_project_access (
  firm_id                uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  contractor_user_id     uuid NOT NULL,
  project_id             uuid NOT NULL,
  granted_at             timestamptz NOT NULL DEFAULT now(),
  granted_by_user_id     uuid NOT NULL,
  revoked_at             timestamptz,
  can_upload_logs        boolean NOT NULL DEFAULT true,
  can_view_budget        boolean NOT NULL DEFAULT false,
  PRIMARY KEY (firm_id, contractor_user_id, project_id)
);
ALTER TABLE contractor_project_access ADD CONSTRAINT cpa_contractor_firm_fkey
  FOREIGN KEY (contractor_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE CASCADE;
ALTER TABLE contractor_project_access ADD CONSTRAINT cpa_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE contractor_project_access ADD CONSTRAINT cpa_grantor_firm_fkey
  FOREIGN KEY (granted_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE RESTRICT;

CREATE INDEX cpa_project_idx    ON contractor_project_access(firm_id, project_id);
CREATE INDEX cpa_contractor_idx ON contractor_project_access(firm_id, contractor_user_id) WHERE revoked_at IS NULL;

ALTER TABLE contractor_project_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE contractor_project_access FORCE ROW LEVEL SECURITY;
CREATE POLICY cpa_select ON contractor_project_access FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY cpa_insert ON contractor_project_access FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY cpa_update ON contractor_project_access FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY cpa_delete ON contractor_project_access FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON contractor_project_access TO id_ops_app;
