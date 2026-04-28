-- 0021_financial_intelligence.sql
-- Slice 3G Part B — Financial intelligence snapshots.
--
-- Five firm-scoped composite-PK snapshot tables:
--   project_financial_metrics, cashflow_forecasts, vendor_concentration,
--   subcontractor_concentration, ar_aging_per_client.
-- All snapshots: identity is composite (no surrogate id), FORCE RLS,
-- uniform 4-policy RLS pattern (firm_id = current_firm_id()).

BEGIN;

-- ─── project_financial_metrics ────────────────────────────────────────
CREATE TABLE project_financial_metrics (
  firm_id                       uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id                    uuid NOT NULL,
  computed_at                   timestamptz NOT NULL DEFAULT now(),
  quoted_revenue_cents          bigint NOT NULL DEFAULT 0,
  actual_revenue_cents          bigint NOT NULL DEFAULT 0,
  quoted_cost_cents             bigint NOT NULL DEFAULT 0,
  actual_cost_cents             bigint NOT NULL DEFAULT 0,
  quoted_margin_cents           bigint NOT NULL DEFAULT 0,
  actual_margin_cents           bigint NOT NULL DEFAULT 0,
  margin_variance_cents         bigint NOT NULL DEFAULT 0,
  margin_variance_pct_bps       integer,
  materials_quoted_cents        bigint NOT NULL DEFAULT 0,
  materials_actual_cents        bigint NOT NULL DEFAULT 0,
  labor_quoted_cents            bigint NOT NULL DEFAULT 0,
  labor_actual_cents            bigint NOT NULL DEFAULT 0,
  subcontractor_committed_cents bigint NOT NULL DEFAULT 0,
  subcontractor_invoiced_cents  bigint NOT NULL DEFAULT 0,
  supplier_invoiced_cents       bigint NOT NULL DEFAULT 0,
  supplier_paid_cents           bigint NOT NULL DEFAULT 0,
  ar_outstanding_cents          bigint NOT NULL DEFAULT 0,
  ar_overdue_cents              bigint NOT NULL DEFAULT 0,
  phase_burn_data               jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_invoice_at               timestamptz,
  last_payment_at               timestamptz,
  PRIMARY KEY (firm_id, project_id)
);
ALTER TABLE project_financial_metrics ADD CONSTRAINT pfm_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;

CREATE INDEX pfm_firm_idx ON project_financial_metrics(firm_id);
CREATE INDEX pfm_variance_idx ON project_financial_metrics(firm_id, margin_variance_pct_bps);

ALTER TABLE project_financial_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_financial_metrics FORCE ROW LEVEL SECURITY;
CREATE POLICY pfm_select ON project_financial_metrics FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY pfm_insert ON project_financial_metrics FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY pfm_update ON project_financial_metrics FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY pfm_delete ON project_financial_metrics FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON project_financial_metrics TO id_ops_app;

-- ─── cashflow_forecasts (one row per firm) ────────────────────────────
CREATE TABLE cashflow_forecasts (
  firm_id        uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  forecast_date  date NOT NULL DEFAULT CURRENT_DATE,
  horizon_days   integer NOT NULL DEFAULT 90,
  forecast_data  jsonb NOT NULL DEFAULT '{}'::jsonb,
  assumptions    jsonb NOT NULL DEFAULT '{}'::jsonb,
  computed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (firm_id)
);

ALTER TABLE cashflow_forecasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cashflow_forecasts FORCE ROW LEVEL SECURITY;
CREATE POLICY cf_select ON cashflow_forecasts FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY cf_insert ON cashflow_forecasts FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY cf_update ON cashflow_forecasts FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY cf_delete ON cashflow_forecasts FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON cashflow_forecasts TO id_ops_app;

-- ─── vendor_concentration ─────────────────────────────────────────────
CREATE TABLE vendor_concentration (
  firm_id                  uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  vendor_id                uuid NOT NULL,
  ytd_spend_cents          bigint NOT NULL DEFAULT 0,
  ytd_spend_pct_bps        integer NOT NULL DEFAULT 0,
  is_concentration_risk    boolean NOT NULL DEFAULT false,
  computed_at              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (firm_id, vendor_id)
);
ALTER TABLE vendor_concentration ADD CONSTRAINT vc_vendor_firm_fkey
  FOREIGN KEY (vendor_id, firm_id) REFERENCES vendors(id, firm_id) ON DELETE CASCADE;

CREATE INDEX vc_firm_idx ON vendor_concentration(firm_id, is_concentration_risk);

ALTER TABLE vendor_concentration ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_concentration FORCE ROW LEVEL SECURITY;
CREATE POLICY vc_select ON vendor_concentration FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY vc_insert ON vendor_concentration FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY vc_update ON vendor_concentration FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY vc_delete ON vendor_concentration FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON vendor_concentration TO id_ops_app;

-- ─── subcontractor_concentration ──────────────────────────────────────
CREATE TABLE subcontractor_concentration (
  firm_id                  uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  subcontractor_id         uuid NOT NULL,
  ytd_spend_cents          bigint NOT NULL DEFAULT 0,
  ytd_spend_pct_bps        integer NOT NULL DEFAULT 0,
  is_concentration_risk    boolean NOT NULL DEFAULT false,
  computed_at              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (firm_id, subcontractor_id)
);
ALTER TABLE subcontractor_concentration ADD CONSTRAINT sc_sub_firm_fkey
  FOREIGN KEY (subcontractor_id, firm_id) REFERENCES subcontractors(id, firm_id) ON DELETE CASCADE;

CREATE INDEX sc_firm_idx ON subcontractor_concentration(firm_id, is_concentration_risk);

ALTER TABLE subcontractor_concentration ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcontractor_concentration FORCE ROW LEVEL SECURITY;
CREATE POLICY sc_select ON subcontractor_concentration FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY sc_insert ON subcontractor_concentration FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY sc_update ON subcontractor_concentration FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY sc_delete ON subcontractor_concentration FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON subcontractor_concentration TO id_ops_app;

-- ─── ar_aging_per_client ──────────────────────────────────────────────
CREATE TABLE ar_aging_per_client (
  firm_id                   uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  client_id                 uuid NOT NULL,
  bucket_0_30_cents         bigint NOT NULL DEFAULT 0,
  bucket_31_60_cents        bigint NOT NULL DEFAULT 0,
  bucket_61_90_cents        bigint NOT NULL DEFAULT 0,
  bucket_90_plus_cents      bigint NOT NULL DEFAULT 0,
  total_outstanding_cents   bigint NOT NULL DEFAULT 0,
  weighted_days_overdue_x100 bigint NOT NULL DEFAULT 0,
  repeat_late_payer         boolean NOT NULL DEFAULT false,
  last_payment_at           timestamptz,
  computed_at               timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (firm_id, client_id)
);
ALTER TABLE ar_aging_per_client ADD CONSTRAINT arac_client_firm_fkey
  FOREIGN KEY (client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;

CREATE INDEX arac_firm_idx ON ar_aging_per_client(firm_id);
CREATE INDEX arac_overdue_idx ON ar_aging_per_client(firm_id, total_outstanding_cents);

ALTER TABLE ar_aging_per_client ENABLE ROW LEVEL SECURITY;
ALTER TABLE ar_aging_per_client FORCE ROW LEVEL SECURITY;
CREATE POLICY arac_select ON ar_aging_per_client FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY arac_insert ON ar_aging_per_client FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY arac_update ON ar_aging_per_client FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY arac_delete ON ar_aging_per_client FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON ar_aging_per_client TO id_ops_app;

COMMIT;
