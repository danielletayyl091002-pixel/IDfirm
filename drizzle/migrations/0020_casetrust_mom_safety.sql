-- 0020_casetrust_mom_safety.sql
-- Slice 3D.2-A — Foundation for CaseTrust disputes, deposit protection,
-- MOM work permits, and workplace safety incidents.
--
-- Six firm-scoped tables with FORCE RLS + uniform policies; composite FKs
-- use the PG15+ ON DELETE SET NULL (col_list) syntax (matches 0016/0017/0019).
-- Subcontractor_workers gains MOM work-permit fields + nationality / passport.
-- Subcontractors gains BizSAFE level. firms.casetrust_registered already exists
-- from 0007 (no-op here).

BEGIN;

-- ─── enums ──────────────────────────────────────────────────────────────
CREATE TYPE dispute_status AS ENUM (
  'raised', 'under_review', 'response_drafted',
  'resolved_amicable', 'escalated_to_casetrust', 'closed'
);

CREATE TYPE dispute_category AS ENUM (
  'workmanship_quality', 'delay', 'payment', 'scope_change',
  'material_substitution', 'safety', 'other'
);

CREATE TYPE deposit_protection_status AS ENUM (
  'not_applicable', 'held_in_escrow', 'partially_released',
  'fully_released', 'disputed', 'forfeited'
);

CREATE TYPE work_permit_type AS ENUM (
  'citizen', 'pr', 's_pass', 'work_permit',
  'employment_pass', 'not_applicable', 'other'
);

CREATE TYPE work_permit_status AS ENUM (
  'valid', 'expiring_soon', 'expired',
  'pending_renewal', 'cancelled', 'not_applicable'
);

CREATE TYPE incident_severity AS ENUM (
  'near_miss', 'first_aid', 'minor', 'reportable', 'major'
);

CREATE TYPE incident_status AS ENUM (
  'reported', 'under_investigation', 'mom_submitted', 'closed', 'pending_action'
);

-- ─── casetrust_disputes ─────────────────────────────────────────────────
CREATE TABLE casetrust_disputes (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                 uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id              uuid NOT NULL,
  client_id               uuid NOT NULL,
  category                dispute_category NOT NULL DEFAULT 'other',
  status                  dispute_status NOT NULL DEFAULT 'raised',
  title                   text NOT NULL,
  description             text NOT NULL,
  raised_at               timestamptz NOT NULL DEFAULT now(),
  raised_by_user_id       uuid,
  raised_by_party         text NOT NULL DEFAULT 'firm'
    CHECK (raised_by_party IN ('firm', 'client')),
  assigned_to_user_id     uuid,
  response_draft          text,
  response_sent_at        timestamptz,
  response_sent_by_user_id uuid,
  resolution_summary      text,
  resolved_at             timestamptz,
  escalated_at            timestamptz,
  escalation_reference    text,
  closed_at               timestamptz,
  amount_in_dispute_cents bigint,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE casetrust_disputes ADD CONSTRAINT cd_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE casetrust_disputes ADD CONSTRAINT cd_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE casetrust_disputes ADD CONSTRAINT cd_client_firm_fkey
  FOREIGN KEY (client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;
ALTER TABLE casetrust_disputes ADD CONSTRAINT cd_raiser_firm_fkey
  FOREIGN KEY (raised_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (raised_by_user_id);
ALTER TABLE casetrust_disputes ADD CONSTRAINT cd_assignee_firm_fkey
  FOREIGN KEY (assigned_to_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (assigned_to_user_id);
ALTER TABLE casetrust_disputes ADD CONSTRAINT cd_responder_firm_fkey
  FOREIGN KEY (response_sent_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (response_sent_by_user_id);

CREATE INDEX cd_firm_status_raised_idx ON casetrust_disputes(firm_id, status, raised_at DESC);
CREATE INDEX cd_firm_project_status_idx ON casetrust_disputes(firm_id, project_id, status);
-- clients composite key for FK target
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'clients_id_firm_key') THEN
    ALTER TABLE clients ADD CONSTRAINT clients_id_firm_key UNIQUE (id, firm_id);
  END IF;
END $$;

ALTER TABLE casetrust_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE casetrust_disputes FORCE ROW LEVEL SECURITY;
CREATE POLICY cd_select ON casetrust_disputes FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY cd_insert ON casetrust_disputes FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY cd_update ON casetrust_disputes FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY cd_delete ON casetrust_disputes FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON casetrust_disputes TO id_ops_app;

-- ─── dispute_events (append-only audit) ────────────────────────────────
CREATE TABLE dispute_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id         uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  dispute_id      uuid NOT NULL,
  event_type      text NOT NULL CHECK (event_type IN (
    'dispute.raised','dispute.status_changed','dispute.assigned',
    'dispute.response_drafted','dispute.response_sent',
    'dispute.escalated','dispute.closed','dispute.note_added'
  )),
  from_status     dispute_status,
  to_status       dispute_status,
  payload         jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id   uuid,
  occurred_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE dispute_events ADD CONSTRAINT de_dispute_firm_fkey
  FOREIGN KEY (dispute_id, firm_id) REFERENCES casetrust_disputes(id, firm_id) ON DELETE CASCADE;
ALTER TABLE dispute_events ADD CONSTRAINT de_actor_firm_fkey
  FOREIGN KEY (actor_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (actor_user_id);

CREATE INDEX de_dispute_idx ON dispute_events(firm_id, dispute_id, occurred_at DESC);
CREATE INDEX de_firm_idx    ON dispute_events(firm_id, occurred_at DESC);

ALTER TABLE dispute_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispute_events FORCE ROW LEVEL SECURITY;
CREATE POLICY de_select ON dispute_events FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY de_insert ON dispute_events FOR INSERT WITH CHECK (firm_id = current_firm_id());
GRANT SELECT, INSERT ON dispute_events TO id_ops_app;

-- ─── deposit_protections ────────────────────────────────────────────────
CREATE TABLE deposit_protections (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                     uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id                  uuid NOT NULL,
  protection_status           deposit_protection_status NOT NULL DEFAULT 'not_applicable',
  total_deposit_cents         bigint NOT NULL DEFAULT 0,
  released_cents              bigint NOT NULL DEFAULT 0,
  forfeited_cents             bigint NOT NULL DEFAULT 0,
  escrow_provider             text,
  escrow_reference            text,
  forfeiture_reason           text,
  notes                       text,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE deposit_protections ADD CONSTRAINT dp_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE deposit_protections ADD CONSTRAINT dp_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE deposit_protections ADD CONSTRAINT dp_project_uniq UNIQUE (firm_id, project_id);

CREATE INDEX dp_firm_idx ON deposit_protections(firm_id, protection_status);

ALTER TABLE deposit_protections ENABLE ROW LEVEL SECURITY;
ALTER TABLE deposit_protections FORCE ROW LEVEL SECURITY;
CREATE POLICY dp_select ON deposit_protections FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY dp_insert ON deposit_protections FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY dp_update ON deposit_protections FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY dp_delete ON deposit_protections FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON deposit_protections TO id_ops_app;

-- ─── deposit_release_milestones ────────────────────────────────────────
-- ensure project_milestones has (id, firm_id) unique
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_milestones_id_firm_key') THEN
    ALTER TABLE project_milestones ADD CONSTRAINT project_milestones_id_firm_key UNIQUE (id, firm_id);
  END IF;
END $$;

CREATE TABLE deposit_release_milestones (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                 uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  deposit_protection_id   uuid NOT NULL,
  milestone_id            uuid NOT NULL,
  release_pct_bps         integer NOT NULL CHECK (release_pct_bps BETWEEN 0 AND 10000),
  release_amount_cents    bigint NOT NULL DEFAULT 0,
  released_at             timestamptz,
  released_by_user_id     uuid,
  notes                   text,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE deposit_release_milestones ADD CONSTRAINT drm_dp_firm_fkey
  FOREIGN KEY (deposit_protection_id, firm_id) REFERENCES deposit_protections(id, firm_id) ON DELETE CASCADE;
ALTER TABLE deposit_release_milestones ADD CONSTRAINT drm_milestone_firm_fkey
  FOREIGN KEY (milestone_id, firm_id) REFERENCES project_milestones(id, firm_id) ON DELETE CASCADE;
ALTER TABLE deposit_release_milestones ADD CONSTRAINT drm_releaser_firm_fkey
  FOREIGN KEY (released_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (released_by_user_id);
ALTER TABLE deposit_release_milestones ADD CONSTRAINT drm_dp_milestone_uniq
  UNIQUE (firm_id, deposit_protection_id, milestone_id);

CREATE INDEX drm_firm_idx ON deposit_release_milestones(firm_id);
CREATE INDEX drm_dp_idx ON deposit_release_milestones(firm_id, deposit_protection_id);

ALTER TABLE deposit_release_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE deposit_release_milestones FORCE ROW LEVEL SECURITY;
CREATE POLICY drm_select ON deposit_release_milestones FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY drm_insert ON deposit_release_milestones FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY drm_update ON deposit_release_milestones FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY drm_delete ON deposit_release_milestones FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON deposit_release_milestones TO id_ops_app;

-- ─── workplace_incidents ───────────────────────────────────────────────
CREATE TABLE workplace_incidents (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                   uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id                uuid NOT NULL,
  occurred_at               timestamptz NOT NULL DEFAULT now(),
  reported_at               timestamptz NOT NULL DEFAULT now(),
  reported_by_user_id       uuid,
  severity                  incident_severity NOT NULL DEFAULT 'minor',
  status                    incident_status NOT NULL DEFAULT 'reported',
  title                     text NOT NULL,
  description               text NOT NULL,
  location_at_site          text,
  injured_party_name        text,
  injured_party_role        text,
  injured_party_subcontractor_id uuid,
  immediate_action_taken    text,
  root_cause_analysis       text,
  corrective_actions        text,
  mom_form_1a_required      boolean NOT NULL DEFAULT false,
  mom_form_1a_submitted_at  timestamptz,
  mom_form_1a_reference     text,
  closed_at                 timestamptz,
  closed_by_user_id         uuid,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE workplace_incidents ADD CONSTRAINT wi_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE workplace_incidents ADD CONSTRAINT wi_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE workplace_incidents ADD CONSTRAINT wi_reporter_firm_fkey
  FOREIGN KEY (reported_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (reported_by_user_id);
ALTER TABLE workplace_incidents ADD CONSTRAINT wi_closer_firm_fkey
  FOREIGN KEY (closed_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (closed_by_user_id);
ALTER TABLE workplace_incidents ADD CONSTRAINT wi_subcontractor_firm_fkey
  FOREIGN KEY (injured_party_subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id)
  ON DELETE SET NULL (injured_party_subcontractor_id);

CREATE INDEX wi_firm_status_idx ON workplace_incidents(firm_id, status, occurred_at DESC);
CREATE INDEX wi_firm_project_idx ON workplace_incidents(firm_id, project_id, occurred_at DESC);
CREATE INDEX wi_firm_severity_idx ON workplace_incidents(firm_id, severity, occurred_at DESC);
CREATE INDEX wi_mom_overdue_idx ON workplace_incidents(firm_id, occurred_at)
  WHERE mom_form_1a_required AND mom_form_1a_submitted_at IS NULL;

ALTER TABLE workplace_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE workplace_incidents FORCE ROW LEVEL SECURITY;
CREATE POLICY wi_select ON workplace_incidents FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY wi_insert ON workplace_incidents FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY wi_update ON workplace_incidents FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY wi_delete ON workplace_incidents FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON workplace_incidents TO id_ops_app;

-- ─── incident_attachments (composite-PK firm-scoped) ────────────────────
CREATE TABLE incident_attachments (
  firm_id         uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  incident_id     uuid NOT NULL,
  document_id     uuid NOT NULL,
  attached_at     timestamptz NOT NULL DEFAULT now(),
  attached_by_user_id uuid,
  caption         text,
  PRIMARY KEY (firm_id, incident_id, document_id)
);
ALTER TABLE incident_attachments ADD CONSTRAINT ia_incident_firm_fkey
  FOREIGN KEY (incident_id, firm_id) REFERENCES workplace_incidents(id, firm_id) ON DELETE CASCADE;
ALTER TABLE incident_attachments ADD CONSTRAINT ia_doc_firm_fkey
  FOREIGN KEY (document_id, firm_id) REFERENCES documents(id, firm_id) ON DELETE CASCADE;
ALTER TABLE incident_attachments ADD CONSTRAINT ia_attacher_firm_fkey
  FOREIGN KEY (attached_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (attached_by_user_id);

CREATE INDEX ia_firm_idx ON incident_attachments(firm_id, incident_id);

ALTER TABLE incident_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_attachments FORCE ROW LEVEL SECURITY;
CREATE POLICY ia_select ON incident_attachments FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY ia_insert ON incident_attachments FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY ia_update ON incident_attachments FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY ia_delete ON incident_attachments FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON incident_attachments TO id_ops_app;

-- ─── extensions to existing tables ─────────────────────────────────────
ALTER TABLE subcontractor_workers
  ADD COLUMN nationality text,
  ADD COLUMN nric_or_fin_masked text,
  ADD COLUMN passport_number_masked text,
  ADD COLUMN work_permit_type work_permit_type NOT NULL DEFAULT 'not_applicable',
  ADD COLUMN work_permit_number text,
  ADD COLUMN work_permit_expiry_date date,
  ADD COLUMN work_permit_status work_permit_status NOT NULL DEFAULT 'not_applicable',
  ADD COLUMN basic_salary_cents bigint;

CREATE INDEX scw_work_permit_idx ON subcontractor_workers(firm_id, work_permit_status, work_permit_expiry_date)
  WHERE work_permit_status IN ('valid','expiring_soon','pending_renewal');

ALTER TABLE subcontractors
  ADD COLUMN bizsafe_level text
    CHECK (bizsafe_level IS NULL OR bizsafe_level IN ('not_applicable','level_1','level_2','level_3','level_4','star')),
  ADD COLUMN bizsafe_expiry_date date;

-- firms.casetrust_registered already exists (added in 0007). No-op.

COMMIT;
