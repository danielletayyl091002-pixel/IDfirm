-- 0019_subcontractors.sql
-- Slice 3E — Subcontractor management.
--
-- Four enums (trade, subcontractor_status, subcontractor_engagement_status,
-- worker_status) and eight firm-scoped tables. Composite FKs use the PG15+
-- ON DELETE SET NULL (col_list) syntax for nullable refs (matches 0016/0017).
-- All firm-scoped tables enable + FORCE RLS with the uniform policy.

BEGIN;

-- ─── enums ──────────────────────────────────────────────────────────────
CREATE TYPE trade AS ENUM (
  'carpentry', 'tiling', 'painting', 'electrical', 'plumbing',
  'ceiling_partition', 'glasswork', 'aircon_mep', 'general', 'specialist'
);

CREATE TYPE subcontractor_status AS ENUM (
  'active', 'inactive', 'blacklisted', 'pending_review'
);

CREATE TYPE subcontractor_engagement_status AS ENUM (
  'proposed', 'engaged', 'completed', 'cancelled'
);

CREATE TYPE worker_status AS ENUM ('active', 'on_leave', 'terminated');

-- ─── subcontractors ─────────────────────────────────────────────────────
CREATE TABLE subcontractors (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  name                text NOT NULL,
  company_name        text,
  trades              trade[] NOT NULL DEFAULT ARRAY[]::trade[],
  status              subcontractor_status NOT NULL DEFAULT 'active',
  preferred           boolean NOT NULL DEFAULT false,
  contact_name        text,
  contact_phone       text,
  contact_email       text,
  uen                 text,
  notes               text,
  linked_vendor_id    uuid,
  blacklist_reason    text,
  blacklisted_at      timestamptz,
  blacklisted_by_user_id uuid,
  created_by_user_id  uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE subcontractors ADD CONSTRAINT subcontractors_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE subcontractors ADD CONSTRAINT subcontractors_vendor_firm_fkey
  FOREIGN KEY (linked_vendor_id, firm_id) REFERENCES vendors(id, firm_id)
  ON DELETE SET NULL (linked_vendor_id);
ALTER TABLE subcontractors ADD CONSTRAINT subcontractors_blacklister_firm_fkey
  FOREIGN KEY (blacklisted_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (blacklisted_by_user_id);
ALTER TABLE subcontractors ADD CONSTRAINT subcontractors_creator_firm_fkey
  FOREIGN KEY (created_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (created_by_user_id);

CREATE INDEX subcontractors_firm_idx       ON subcontractors(firm_id);
CREATE INDEX subcontractors_status_idx     ON subcontractors(firm_id, status);
CREATE INDEX subcontractors_preferred_idx  ON subcontractors(firm_id, preferred) WHERE preferred = true;
CREATE INDEX subcontractors_trades_gin_idx ON subcontractors USING GIN (trades);

ALTER TABLE subcontractors ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcontractors FORCE ROW LEVEL SECURITY;
CREATE POLICY subcontractors_select ON subcontractors FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY subcontractors_insert ON subcontractors FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY subcontractors_update ON subcontractors FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY subcontractors_delete ON subcontractors FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON subcontractors TO id_ops_app;

-- ─── bidirectional vendor↔subcontractor link ───────────────────────────
ALTER TABLE vendors ADD COLUMN linked_subcontractor_id uuid;
ALTER TABLE vendors ADD CONSTRAINT vendors_subcontractor_firm_fkey
  FOREIGN KEY (linked_subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id)
  ON DELETE SET NULL (linked_subcontractor_id);

-- ─── subcontractor_workers ──────────────────────────────────────────────
CREATE TABLE subcontractor_workers (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  subcontractor_id    uuid NOT NULL,
  name                text NOT NULL,
  role                text,
  phone               text,
  nric_last4          text,
  trade               trade,
  status              worker_status NOT NULL DEFAULT 'active',
  hired_at            date,
  terminated_at       date,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE subcontractor_workers ADD CONSTRAINT scw_sub_firm_fkey
  FOREIGN KEY (subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id) ON DELETE CASCADE;

CREATE INDEX scw_firm_idx ON subcontractor_workers(firm_id);
CREATE INDEX scw_sub_idx  ON subcontractor_workers(firm_id, subcontractor_id, status);

ALTER TABLE subcontractor_workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcontractor_workers FORCE ROW LEVEL SECURITY;
CREATE POLICY scw_select ON subcontractor_workers FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY scw_insert ON subcontractor_workers FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scw_update ON subcontractor_workers FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scw_delete ON subcontractor_workers FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON subcontractor_workers TO id_ops_app;

-- ─── subcontractor_rate_cards ───────────────────────────────────────────
CREATE TABLE subcontractor_rate_cards (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  subcontractor_id    uuid NOT NULL,
  trade               trade NOT NULL,
  unit                text NOT NULL,
  rate_cents          integer NOT NULL,
  currency            text NOT NULL DEFAULT 'SGD',
  effective_from      date NOT NULL DEFAULT CURRENT_DATE,
  effective_to        date,
  superseded_by_id    uuid,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE subcontractor_rate_cards ADD CONSTRAINT scrc_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE subcontractor_rate_cards ADD CONSTRAINT scrc_sub_firm_fkey
  FOREIGN KEY (subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id) ON DELETE CASCADE;

CREATE INDEX scrc_firm_idx ON subcontractor_rate_cards(firm_id);
CREATE INDEX scrc_sub_trade_eff_idx
  ON subcontractor_rate_cards(firm_id, subcontractor_id, trade, effective_from DESC);

ALTER TABLE subcontractor_rate_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcontractor_rate_cards FORCE ROW LEVEL SECURITY;
CREATE POLICY scrc_select ON subcontractor_rate_cards FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY scrc_insert ON subcontractor_rate_cards FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scrc_update ON subcontractor_rate_cards FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scrc_delete ON subcontractor_rate_cards FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON subcontractor_rate_cards TO id_ops_app;

-- ─── subcontractor_project_assignments ──────────────────────────────────
CREATE TABLE subcontractor_project_assignments (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  subcontractor_id    uuid NOT NULL,
  project_id          uuid NOT NULL,
  trade               trade NOT NULL,
  status              subcontractor_engagement_status NOT NULL DEFAULT 'proposed',
  scope_summary       text,
  start_date          date,
  end_date            date,
  agreed_rate_cents   integer,
  agreed_unit         text,
  rate_card_id        uuid,
  proposed_by_user_id uuid,
  approved_by_user_id uuid,
  approved_at         timestamptz,
  completed_at        timestamptz,
  cancelled_at        timestamptz,
  cancellation_reason text,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE subcontractor_project_assignments ADD CONSTRAINT scpa_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE subcontractor_project_assignments ADD CONSTRAINT scpa_sub_firm_fkey
  FOREIGN KEY (subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id) ON DELETE CASCADE;
ALTER TABLE subcontractor_project_assignments ADD CONSTRAINT scpa_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE subcontractor_project_assignments ADD CONSTRAINT scpa_ratecard_firm_fkey
  FOREIGN KEY (rate_card_id, firm_id) REFERENCES subcontractor_rate_cards(id, firm_id)
  ON DELETE SET NULL (rate_card_id);

CREATE INDEX scpa_firm_idx     ON subcontractor_project_assignments(firm_id);
CREATE INDEX scpa_sub_idx      ON subcontractor_project_assignments(firm_id, subcontractor_id, status);
CREATE INDEX scpa_project_idx  ON subcontractor_project_assignments(firm_id, project_id, status);
CREATE INDEX scpa_dates_idx    ON subcontractor_project_assignments(firm_id, start_date, end_date);

ALTER TABLE subcontractor_project_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcontractor_project_assignments FORCE ROW LEVEL SECURITY;
CREATE POLICY scpa_select ON subcontractor_project_assignments FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY scpa_insert ON subcontractor_project_assignments FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scpa_update ON subcontractor_project_assignments FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scpa_delete ON subcontractor_project_assignments FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON subcontractor_project_assignments TO id_ops_app;

-- ─── subcontractor_availability ────────────────────────────────────────
CREATE TABLE subcontractor_availability (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id               uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  subcontractor_id      uuid NOT NULL,
  start_date            date NOT NULL,
  end_date              date NOT NULL,
  kind                  text NOT NULL DEFAULT 'available'
    CHECK (kind IN ('available', 'booked', 'blackout')),
  linked_assignment_id  uuid,
  notes                 text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE subcontractor_availability ADD CONSTRAINT sca_sub_firm_fkey
  FOREIGN KEY (subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id) ON DELETE CASCADE;
ALTER TABLE subcontractor_availability ADD CONSTRAINT sca_assignment_firm_fkey
  FOREIGN KEY (linked_assignment_id, firm_id) REFERENCES subcontractor_project_assignments(id, firm_id)
  ON DELETE SET NULL (linked_assignment_id);

CREATE INDEX sca_firm_idx     ON subcontractor_availability(firm_id);
CREATE INDEX sca_sub_dates_idx ON subcontractor_availability(firm_id, subcontractor_id, start_date, end_date);

ALTER TABLE subcontractor_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcontractor_availability FORCE ROW LEVEL SECURITY;
CREATE POLICY sca_select ON subcontractor_availability FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY sca_insert ON subcontractor_availability FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY sca_update ON subcontractor_availability FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY sca_delete ON subcontractor_availability FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON subcontractor_availability TO id_ops_app;

-- ─── subcontractor_compliance_docs ─────────────────────────────────────
CREATE TABLE subcontractor_compliance_docs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  subcontractor_id    uuid NOT NULL,
  doc_type            text NOT NULL,
  reference           text,
  issuer              text,
  issued_on           date,
  expires_on          date,
  status              text NOT NULL DEFAULT 'valid'
    CHECK (status IN ('valid','expiring','expired','revoked','pending')),
  document_id         uuid,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
-- documents needs (id, firm_id) UNIQUE to support composite FK; add if missing.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'documents_id_firm_key'
  ) THEN
    ALTER TABLE documents ADD CONSTRAINT documents_id_firm_key UNIQUE (id, firm_id);
  END IF;
END $$;
ALTER TABLE subcontractor_compliance_docs ADD CONSTRAINT sccd_sub_firm_fkey
  FOREIGN KEY (subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id) ON DELETE CASCADE;
ALTER TABLE subcontractor_compliance_docs ADD CONSTRAINT sccd_doc_firm_fkey
  FOREIGN KEY (document_id, firm_id) REFERENCES documents(id, firm_id)
  ON DELETE SET NULL (document_id);

CREATE INDEX sccd_firm_idx          ON subcontractor_compliance_docs(firm_id);
CREATE INDEX sccd_sub_idx           ON subcontractor_compliance_docs(firm_id, subcontractor_id);
CREATE INDEX sccd_expiring_idx      ON subcontractor_compliance_docs(firm_id, expires_on)
  WHERE expires_on IS NOT NULL AND status IN ('valid','expiring');

ALTER TABLE subcontractor_compliance_docs ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcontractor_compliance_docs FORCE ROW LEVEL SECURITY;
CREATE POLICY sccd_select ON subcontractor_compliance_docs FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY sccd_insert ON subcontractor_compliance_docs FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY sccd_update ON subcontractor_compliance_docs FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY sccd_delete ON subcontractor_compliance_docs FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON subcontractor_compliance_docs TO id_ops_app;

-- ─── subcontractor_metrics (composite-PK snapshot) ─────────────────────
CREATE TABLE subcontractor_metrics (
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  subcontractor_id    uuid NOT NULL,
  computed_at         timestamptz NOT NULL DEFAULT now(),
  total_assignments         integer NOT NULL DEFAULT 0,
  active_assignments        integer NOT NULL DEFAULT 0,
  completed_assignments     integer NOT NULL DEFAULT 0,
  cancelled_assignments     integer NOT NULL DEFAULT 0,
  on_time_rate_bps          integer,
  avg_rating_bps            integer,
  dispute_rate_bps          integer,
  compliance_currency_bps   integer,
  reliability_score_bps     integer,
  last_assignment_at        timestamptz,
  PRIMARY KEY (firm_id, subcontractor_id)
);
ALTER TABLE subcontractor_metrics ADD CONSTRAINT scm_sub_firm_fkey
  FOREIGN KEY (subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id) ON DELETE CASCADE;

CREATE INDEX scm_firm_idx ON subcontractor_metrics(firm_id);

ALTER TABLE subcontractor_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcontractor_metrics FORCE ROW LEVEL SECURITY;
CREATE POLICY scm_select ON subcontractor_metrics FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY scm_insert ON subcontractor_metrics FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scm_update ON subcontractor_metrics FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scm_delete ON subcontractor_metrics FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON subcontractor_metrics TO id_ops_app;

-- ─── subcontractor_ratings ─────────────────────────────────────────────
CREATE TABLE subcontractor_ratings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  subcontractor_id    uuid NOT NULL,
  assignment_id       uuid NOT NULL,
  rated_by_user_id    uuid,
  rating              integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  on_time             boolean,
  quality             integer CHECK (quality BETWEEN 1 AND 5),
  communication       integer CHECK (communication BETWEEN 1 AND 5),
  dispute_flagged     boolean NOT NULL DEFAULT false,
  comments            text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE subcontractor_ratings ADD CONSTRAINT scr_sub_firm_fkey
  FOREIGN KEY (subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id) ON DELETE CASCADE;
ALTER TABLE subcontractor_ratings ADD CONSTRAINT scr_assignment_firm_fkey
  FOREIGN KEY (assignment_id, firm_id) REFERENCES subcontractor_project_assignments(id, firm_id) ON DELETE CASCADE;
ALTER TABLE subcontractor_ratings ADD CONSTRAINT scr_rater_firm_fkey
  FOREIGN KEY (rated_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (rated_by_user_id);
ALTER TABLE subcontractor_ratings ADD CONSTRAINT scr_assignment_uniq UNIQUE (firm_id, assignment_id);

CREATE INDEX scr_firm_idx ON subcontractor_ratings(firm_id);
CREATE INDEX scr_sub_idx  ON subcontractor_ratings(firm_id, subcontractor_id, created_at DESC);

ALTER TABLE subcontractor_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcontractor_ratings FORCE ROW LEVEL SECURITY;
CREATE POLICY scr_select ON subcontractor_ratings FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY scr_insert ON subcontractor_ratings FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scr_update ON subcontractor_ratings FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY scr_delete ON subcontractor_ratings FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON subcontractor_ratings TO id_ops_app;

COMMIT;
