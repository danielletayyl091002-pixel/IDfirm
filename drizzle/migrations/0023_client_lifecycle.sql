-- 0023_client_lifecycle.sql
-- Slice 3H-A — Client Lifecycle foundation.
--
-- 10 enums + 8 firm-scoped tables (composite FKs PG15+ syntax, FORCE RLS).
-- Plus extensions to clients (tier, lifetime_value_cents, project_count,
-- referred_by_*, response_sla_hours, last_engaged_at, next_touchpoint_due_at,
-- notes_relationship) and firms (tier_thresholds, touchpoint_schedule,
-- dlp_default_months, response_sla_by_tier).

BEGIN;

-- ─── enums ──────────────────────────────────────────────────────────────
CREATE TYPE client_tier AS ENUM ('vip', 'standard', 'one_off', 'prospect');

CREATE TYPE touchpoint_type AS ENUM (
  'check_in', 'defect_review', 'maintenance_offer', 'referral_request',
  'anniversary', 'post_handover_survey', 'custom'
);

CREATE TYPE touchpoint_status AS ENUM (
  'scheduled', 'sent', 'completed', 'skipped', 'cancelled'
);

CREATE TYPE dlp_status AS ENUM ('active', 'extended', 'closed', 'waived');

CREATE TYPE defect_status AS ENUM (
  'reported', 'under_review', 'fix_scheduled', 'fixed', 'disputed', 'closed'
);

CREATE TYPE defect_severity AS ENUM ('cosmetic', 'minor', 'major', 'critical');

CREATE TYPE maintenance_frequency AS ENUM (
  'annual', 'semi_annual', 'quarterly', 'monthly', 'on_demand'
);

CREATE TYPE maintenance_service_type AS ENUM (
  'aircon_servicing', 'touchup_painting', 'deep_clean', 'plumbing_check',
  'electrical_check', 'pest_control', 'general', 'custom'
);

CREATE TYPE maintenance_contract_status AS ENUM (
  'draft', 'active', 'paused', 'expired', 'cancelled', 'renewing'
);

CREATE TYPE upsell_status AS ENUM (
  'identified', 'contacted', 'qualified', 'proposed', 'won', 'lost', 'on_hold'
);

-- ─── client_touchpoints ─────────────────────────────────────────────────
CREATE TABLE client_touchpoints (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  client_id           uuid NOT NULL,
  project_id          uuid,
  touchpoint_type     touchpoint_type NOT NULL DEFAULT 'check_in',
  status              touchpoint_status NOT NULL DEFAULT 'scheduled',
  due_at              timestamptz NOT NULL,
  completed_at        timestamptz,
  assigned_to_user_id uuid,
  linked_comms_id     uuid,
  title               text NOT NULL,
  notes               text,
  skip_reason         text,
  created_by_user_id  uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE client_touchpoints ADD CONSTRAINT client_touchpoints_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE client_touchpoints ADD CONSTRAINT client_touchpoints_client_firm_fkey
  FOREIGN KEY (client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;
ALTER TABLE client_touchpoints ADD CONSTRAINT client_touchpoints_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id)
  ON DELETE SET NULL (project_id);
ALTER TABLE client_touchpoints ADD CONSTRAINT client_touchpoints_assignee_firm_fkey
  FOREIGN KEY (assigned_to_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (assigned_to_user_id);
ALTER TABLE client_touchpoints ADD CONSTRAINT client_touchpoints_creator_firm_fkey
  FOREIGN KEY (created_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (created_by_user_id);

CREATE INDEX client_touchpoints_due_idx ON client_touchpoints(firm_id, status, due_at);
CREATE INDEX client_touchpoints_client_idx ON client_touchpoints(firm_id, client_id, due_at);
CREATE INDEX client_touchpoints_assignee_idx ON client_touchpoints(firm_id, assigned_to_user_id, status);

ALTER TABLE client_touchpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_touchpoints FORCE ROW LEVEL SECURITY;
CREATE POLICY client_touchpoints_select ON client_touchpoints FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY client_touchpoints_insert ON client_touchpoints FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY client_touchpoints_update ON client_touchpoints FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY client_touchpoints_delete ON client_touchpoints FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON client_touchpoints TO id_ops_app;

-- ─── dlp_records ────────────────────────────────────────────────────────
CREATE TABLE dlp_records (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id          uuid NOT NULL,
  client_id           uuid NOT NULL,
  status              dlp_status NOT NULL DEFAULT 'active',
  start_date          date NOT NULL,
  end_date            date NOT NULL,
  duration_months     integer NOT NULL DEFAULT 12,
  closed_at           timestamptz,
  closed_by_user_id   uuid,
  closure_summary     text,
  extension_reason    text,
  waiver_reason       text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE dlp_records ADD CONSTRAINT dlp_records_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE dlp_records ADD CONSTRAINT dlp_records_unique_per_project UNIQUE (firm_id, project_id);
ALTER TABLE dlp_records ADD CONSTRAINT dlp_records_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE dlp_records ADD CONSTRAINT dlp_records_client_firm_fkey
  FOREIGN KEY (client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;
ALTER TABLE dlp_records ADD CONSTRAINT dlp_records_closer_firm_fkey
  FOREIGN KEY (closed_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (closed_by_user_id);

CREATE INDEX dlp_records_status_idx ON dlp_records(firm_id, status, end_date);

ALTER TABLE dlp_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE dlp_records FORCE ROW LEVEL SECURITY;
CREATE POLICY dlp_records_select ON dlp_records FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY dlp_records_insert ON dlp_records FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY dlp_records_update ON dlp_records FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY dlp_records_delete ON dlp_records FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON dlp_records TO id_ops_app;

-- ─── defects ────────────────────────────────────────────────────────────
CREATE TABLE defects (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                  uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id               uuid NOT NULL,
  dlp_id                   uuid,
  status                   defect_status NOT NULL DEFAULT 'reported',
  severity                 defect_severity NOT NULL DEFAULT 'minor',
  title                    text NOT NULL,
  description              text NOT NULL,
  location                 text,
  raised_by_user_id        uuid,
  raised_by_party          text NOT NULL DEFAULT 'firm',
  raised_at                timestamptz NOT NULL DEFAULT now(),
  assigned_subcontractor_id uuid,
  assigned_user_id         uuid,
  scheduled_fix_date       date,
  fixed_at                 timestamptz,
  closed_at                timestamptz,
  closed_by_user_id        uuid,
  fix_summary              text,
  fix_cost_cents           bigint,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE defects ADD CONSTRAINT defects_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE defects ADD CONSTRAINT defects_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE defects ADD CONSTRAINT defects_dlp_firm_fkey
  FOREIGN KEY (dlp_id, firm_id) REFERENCES dlp_records(id, firm_id)
  ON DELETE SET NULL (dlp_id);
ALTER TABLE defects ADD CONSTRAINT defects_subcontractor_firm_fkey
  FOREIGN KEY (assigned_subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id)
  ON DELETE SET NULL (assigned_subcontractor_id);
ALTER TABLE defects ADD CONSTRAINT defects_assigned_user_firm_fkey
  FOREIGN KEY (assigned_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (assigned_user_id);
ALTER TABLE defects ADD CONSTRAINT defects_raiser_firm_fkey
  FOREIGN KEY (raised_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (raised_by_user_id);
ALTER TABLE defects ADD CONSTRAINT defects_closer_firm_fkey
  FOREIGN KEY (closed_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (closed_by_user_id);

CREATE INDEX defects_project_idx ON defects(firm_id, project_id, status);
CREATE INDEX defects_dlp_idx ON defects(firm_id, dlp_id, status);
CREATE INDEX defects_status_idx ON defects(firm_id, status, raised_at);

ALTER TABLE defects ENABLE ROW LEVEL SECURITY;
ALTER TABLE defects FORCE ROW LEVEL SECURITY;
CREATE POLICY defects_select ON defects FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY defects_insert ON defects FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY defects_update ON defects FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY defects_delete ON defects FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON defects TO id_ops_app;

-- ─── defect_attachments (composite-PK) ──────────────────────────────────
CREATE TABLE defect_attachments (
  firm_id            uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  defect_id          uuid NOT NULL,
  document_id        uuid NOT NULL,
  attached_at        timestamptz NOT NULL DEFAULT now(),
  attached_by_user_id uuid,
  caption            text,
  PRIMARY KEY (firm_id, defect_id, document_id)
);
ALTER TABLE defect_attachments ADD CONSTRAINT defect_attachments_defect_firm_fkey
  FOREIGN KEY (defect_id, firm_id) REFERENCES defects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE defect_attachments ADD CONSTRAINT defect_attachments_document_firm_fkey
  FOREIGN KEY (document_id, firm_id) REFERENCES documents(id, firm_id) ON DELETE CASCADE;
ALTER TABLE defect_attachments ADD CONSTRAINT defect_attachments_attacher_firm_fkey
  FOREIGN KEY (attached_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (attached_by_user_id);

CREATE INDEX defect_attachments_defect_idx ON defect_attachments(firm_id, defect_id);

ALTER TABLE defect_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE defect_attachments FORCE ROW LEVEL SECURITY;
CREATE POLICY defect_attachments_select ON defect_attachments FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY defect_attachments_insert ON defect_attachments FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY defect_attachments_update ON defect_attachments FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY defect_attachments_delete ON defect_attachments FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON defect_attachments TO id_ops_app;

-- ─── maintenance_contracts ──────────────────────────────────────────────
CREATE TABLE maintenance_contracts (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  client_id           uuid NOT NULL,
  project_id          uuid,
  status              maintenance_contract_status NOT NULL DEFAULT 'draft',
  service_type        maintenance_service_type NOT NULL DEFAULT 'general',
  frequency           maintenance_frequency NOT NULL DEFAULT 'annual',
  start_date          date NOT NULL,
  end_date            date NOT NULL,
  annual_value_cents  bigint NOT NULL DEFAULT 0,
  visit_value_cents   bigint NOT NULL DEFAULT 0,
  notes               text,
  parent_contract_id  uuid,
  created_by_user_id  uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE maintenance_contracts ADD CONSTRAINT maintenance_contracts_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE maintenance_contracts ADD CONSTRAINT maintenance_contracts_client_firm_fkey
  FOREIGN KEY (client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;
ALTER TABLE maintenance_contracts ADD CONSTRAINT maintenance_contracts_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id)
  ON DELETE SET NULL (project_id);
ALTER TABLE maintenance_contracts ADD CONSTRAINT maintenance_contracts_parent_firm_fkey
  FOREIGN KEY (parent_contract_id, firm_id) REFERENCES maintenance_contracts(id, firm_id)
  ON DELETE SET NULL (parent_contract_id);
ALTER TABLE maintenance_contracts ADD CONSTRAINT maintenance_contracts_creator_firm_fkey
  FOREIGN KEY (created_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (created_by_user_id);

CREATE INDEX maintenance_contracts_client_idx ON maintenance_contracts(firm_id, client_id, status);
CREATE INDEX maintenance_contracts_status_idx ON maintenance_contracts(firm_id, status, end_date);

ALTER TABLE maintenance_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_contracts FORCE ROW LEVEL SECURITY;
CREATE POLICY maintenance_contracts_select ON maintenance_contracts FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY maintenance_contracts_insert ON maintenance_contracts FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY maintenance_contracts_update ON maintenance_contracts FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY maintenance_contracts_delete ON maintenance_contracts FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON maintenance_contracts TO id_ops_app;

-- ─── maintenance_visits ─────────────────────────────────────────────────
CREATE TABLE maintenance_visits (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  contract_id         uuid NOT NULL,
  scheduled_date      date NOT NULL,
  completed_at        timestamptz,
  completed_by_user_id uuid,
  subcontractor_id    uuid,
  visit_status        text NOT NULL DEFAULT 'scheduled',
  notes               text,
  invoice_id          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE maintenance_visits ADD CONSTRAINT maintenance_visits_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE maintenance_visits ADD CONSTRAINT maintenance_visits_contract_firm_fkey
  FOREIGN KEY (contract_id, firm_id) REFERENCES maintenance_contracts(id, firm_id) ON DELETE CASCADE;
ALTER TABLE maintenance_visits ADD CONSTRAINT maintenance_visits_subcontractor_firm_fkey
  FOREIGN KEY (subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id)
  ON DELETE SET NULL (subcontractor_id);
ALTER TABLE maintenance_visits ADD CONSTRAINT maintenance_visits_user_firm_fkey
  FOREIGN KEY (completed_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (completed_by_user_id);
ALTER TABLE maintenance_visits ADD CONSTRAINT maintenance_visits_invoice_firm_fkey
  FOREIGN KEY (invoice_id, firm_id) REFERENCES invoices(id, firm_id)
  ON DELETE SET NULL (invoice_id);

CREATE INDEX maintenance_visits_contract_idx ON maintenance_visits(firm_id, contract_id, scheduled_date);
CREATE INDEX maintenance_visits_schedule_idx ON maintenance_visits(firm_id, visit_status, scheduled_date);

ALTER TABLE maintenance_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_visits FORCE ROW LEVEL SECURITY;
CREATE POLICY maintenance_visits_select ON maintenance_visits FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY maintenance_visits_insert ON maintenance_visits FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY maintenance_visits_update ON maintenance_visits FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY maintenance_visits_delete ON maintenance_visits FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON maintenance_visits TO id_ops_app;

-- ─── upsell_opportunities ───────────────────────────────────────────────
CREATE TABLE upsell_opportunities (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                  uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  client_id                uuid NOT NULL,
  status                   upsell_status NOT NULL DEFAULT 'identified',
  source                   text NOT NULL DEFAULT 'manual',
  title                    text NOT NULL,
  description              text,
  estimated_value_cents    bigint,
  final_revenue_cents      bigint,
  loss_reason              text,
  assigned_to_user_id      uuid,
  linked_lead_id           uuid,
  created_by_user_id       uuid,
  identified_at            timestamptz NOT NULL DEFAULT now(),
  closed_at                timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE upsell_opportunities ADD CONSTRAINT upsell_opportunities_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE upsell_opportunities ADD CONSTRAINT upsell_opportunities_client_firm_fkey
  FOREIGN KEY (client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;
ALTER TABLE upsell_opportunities ADD CONSTRAINT upsell_opportunities_assignee_firm_fkey
  FOREIGN KEY (assigned_to_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (assigned_to_user_id);
ALTER TABLE upsell_opportunities ADD CONSTRAINT upsell_opportunities_lead_firm_fkey
  FOREIGN KEY (linked_lead_id, firm_id) REFERENCES leads(id, firm_id)
  ON DELETE SET NULL (linked_lead_id);
ALTER TABLE upsell_opportunities ADD CONSTRAINT upsell_opportunities_creator_firm_fkey
  FOREIGN KEY (created_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (created_by_user_id);

CREATE INDEX upsell_opportunities_status_idx ON upsell_opportunities(firm_id, status, identified_at);
CREATE INDEX upsell_opportunities_client_idx ON upsell_opportunities(firm_id, client_id);

ALTER TABLE upsell_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE upsell_opportunities FORCE ROW LEVEL SECURITY;
CREATE POLICY upsell_opportunities_select ON upsell_opportunities FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY upsell_opportunities_insert ON upsell_opportunities FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY upsell_opportunities_update ON upsell_opportunities FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY upsell_opportunities_delete ON upsell_opportunities FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON upsell_opportunities TO id_ops_app;

-- ─── referral_credits (composite-PK snapshot) ───────────────────────────
CREATE TABLE referral_credits (
  firm_id                  uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  introducing_client_id    uuid NOT NULL,
  referred_client_id       uuid NOT NULL,
  attributed_user_id       uuid,
  referred_project_count   integer NOT NULL DEFAULT 0,
  referred_lifetime_value_cents bigint NOT NULL DEFAULT 0,
  recorded_at              timestamptz NOT NULL DEFAULT now(),
  computed_at              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (firm_id, introducing_client_id, referred_client_id)
);
ALTER TABLE referral_credits ADD CONSTRAINT referral_credits_introducer_firm_fkey
  FOREIGN KEY (introducing_client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;
ALTER TABLE referral_credits ADD CONSTRAINT referral_credits_referred_firm_fkey
  FOREIGN KEY (referred_client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;
ALTER TABLE referral_credits ADD CONSTRAINT referral_credits_user_firm_fkey
  FOREIGN KEY (attributed_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (attributed_user_id);

CREATE INDEX referral_credits_introducer_idx ON referral_credits(firm_id, introducing_client_id);

ALTER TABLE referral_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE referral_credits FORCE ROW LEVEL SECURITY;
CREATE POLICY referral_credits_select ON referral_credits FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY referral_credits_insert ON referral_credits FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY referral_credits_update ON referral_credits FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY referral_credits_delete ON referral_credits FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON referral_credits TO id_ops_app;

-- ─── clients extensions ─────────────────────────────────────────────────
ALTER TABLE clients ADD COLUMN tier client_tier NOT NULL DEFAULT 'prospect';
ALTER TABLE clients ADD COLUMN tier_override boolean NOT NULL DEFAULT false;
ALTER TABLE clients ADD COLUMN lifetime_value_cents bigint NOT NULL DEFAULT 0;
ALTER TABLE clients ADD COLUMN project_count integer NOT NULL DEFAULT 0;
ALTER TABLE clients ADD COLUMN referred_by_client_id uuid;
ALTER TABLE clients ADD COLUMN referral_source text;
ALTER TABLE clients ADD COLUMN referred_by_user_id uuid;
ALTER TABLE clients ADD COLUMN response_sla_hours integer NOT NULL DEFAULT 24;
ALTER TABLE clients ADD COLUMN last_engaged_at timestamptz;
ALTER TABLE clients ADD COLUMN next_touchpoint_due_at timestamptz;
ALTER TABLE clients ADD COLUMN notes_relationship text;

ALTER TABLE clients ADD CONSTRAINT clients_referred_by_client_firm_fkey
  FOREIGN KEY (referred_by_client_id, firm_id) REFERENCES clients(id, firm_id)
  ON DELETE SET NULL (referred_by_client_id);
ALTER TABLE clients ADD CONSTRAINT clients_referred_by_user_firm_fkey
  FOREIGN KEY (referred_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (referred_by_user_id);

CREATE INDEX clients_tier_idx ON clients(firm_id, tier);
CREATE INDEX clients_next_touchpoint_idx ON clients(firm_id, next_touchpoint_due_at)
  WHERE next_touchpoint_due_at IS NOT NULL;

-- ─── firms extensions ───────────────────────────────────────────────────
ALTER TABLE firms ADD COLUMN tier_thresholds jsonb NOT NULL
  DEFAULT '{"vip_min_cents": 20000000, "standard_min_cents": 5000000}'::jsonb;
ALTER TABLE firms ADD COLUMN touchpoint_schedule jsonb NOT NULL
  DEFAULT '{"days_after_handover": [30, 60, 90, 180, 365]}'::jsonb;
ALTER TABLE firms ADD COLUMN dlp_default_months integer NOT NULL DEFAULT 12;
ALTER TABLE firms ADD COLUMN response_sla_by_tier jsonb NOT NULL
  DEFAULT '{"vip": 4, "standard": 24, "one_off": 48, "prospect": 24}'::jsonb;

COMMIT;
