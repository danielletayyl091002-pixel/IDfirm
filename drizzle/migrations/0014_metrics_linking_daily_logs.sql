-- 0014_metrics_linking_daily_logs.sql
-- Slice 3A.3 — Computed metrics per vendor/client/project/designer,
-- daily project logs, and the missing purchase_orders.project_id link.
--
-- Design notes:
--   • Metrics tables are append-once-per-refresh: primary key is
--     (firm_id, <entity>_id). Recomputes UPSERT via ON CONFLICT. Reads
--     tolerate staleness — UI shows "computed at" timestamp.
--   • bigint for spend to avoid int4 overflow on high-value condo jobs.
--   • On-delete CASCADE from the tracked entity so metrics auto-clean.
--   • project_daily_logs: one per (project, date). Photos stored as
--     jsonb array of document_ids — app-layer validates each id.
--   • purchase_orders now has project_id (nullable — existing POs may
--     have been attached only via quote). Backfill pulls from quotes
--     where possible.

-- ─── vendor_metrics ─────────────────────────────────────────────────────
CREATE TABLE vendor_metrics (
  firm_id                     uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  vendor_id                   uuid NOT NULL,
  computed_at                 timestamptz NOT NULL DEFAULT now(),
  total_po_count              integer NOT NULL DEFAULT 0,
  total_spend_cents           bigint NOT NULL DEFAULT 0,
  ytd_spend_cents             bigint NOT NULL DEFAULT 0,
  active_po_count             integer NOT NULL DEFAULT 0,
  avg_delivery_days           text,
  on_time_rate_bps            integer,
  damage_rate_bps             integer,
  avg_invoice_payment_days    text,
  last_order_at               timestamptz,
  last_invoice_at             timestamptz,
  reliability_score_bps       integer,
  PRIMARY KEY (firm_id, vendor_id)
);
ALTER TABLE vendor_metrics ADD CONSTRAINT vendor_metrics_vendor_firm_fkey
  FOREIGN KEY (vendor_id, firm_id) REFERENCES vendors(id, firm_id) ON DELETE CASCADE;
ALTER TABLE vendor_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_metrics FORCE ROW LEVEL SECURITY;
CREATE POLICY vendor_metrics_select ON vendor_metrics FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY vendor_metrics_insert ON vendor_metrics FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY vendor_metrics_update ON vendor_metrics FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY vendor_metrics_delete ON vendor_metrics FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON vendor_metrics TO id_ops_app;

-- ─── client_metrics ─────────────────────────────────────────────────────
CREATE TABLE client_metrics (
  firm_id                     uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  client_id                   uuid NOT NULL,
  computed_at                 timestamptz NOT NULL DEFAULT now(),
  lifetime_value_cents        bigint NOT NULL DEFAULT 0,
  active_project_count        integer NOT NULL DEFAULT 0,
  total_project_count         integer NOT NULL DEFAULT 0,
  total_quote_count           integer NOT NULL DEFAULT 0,
  days_since_last_interaction integer,
  avg_payment_days_late       text,
  upsell_candidate            boolean NOT NULL DEFAULT false,
  in_defect_period_count      integer NOT NULL DEFAULT 0,
  referral_count              integer NOT NULL DEFAULT 0,
  PRIMARY KEY (firm_id, client_id)
);
ALTER TABLE client_metrics ADD CONSTRAINT client_metrics_client_firm_fkey
  FOREIGN KEY (client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;
ALTER TABLE client_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_metrics FORCE ROW LEVEL SECURITY;
CREATE POLICY client_metrics_select ON client_metrics FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY client_metrics_insert ON client_metrics FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY client_metrics_update ON client_metrics FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY client_metrics_delete ON client_metrics FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON client_metrics TO id_ops_app;

-- ─── project_metrics ────────────────────────────────────────────────────
CREATE TABLE project_metrics (
  firm_id                uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id             uuid NOT NULL,
  computed_at            timestamptz NOT NULL DEFAULT now(),
  budget_used_cents      bigint NOT NULL DEFAULT 0,
  budget_used_pct_bps    integer,
  schedule_health_days   integer,
  avg_phase_days         text,
  open_milestones        integer NOT NULL DEFAULT 0,
  overdue_milestones     integer NOT NULL DEFAULT 0,
  outstanding_approvals  integer NOT NULL DEFAULT 0,
  total_documents        integer NOT NULL DEFAULT 0,
  total_comms            integer NOT NULL DEFAULT 0,
  PRIMARY KEY (firm_id, project_id)
);
ALTER TABLE project_metrics ADD CONSTRAINT project_metrics_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE project_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_metrics FORCE ROW LEVEL SECURITY;
CREATE POLICY project_metrics_select ON project_metrics FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY project_metrics_insert ON project_metrics FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY project_metrics_update ON project_metrics FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY project_metrics_delete ON project_metrics FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON project_metrics TO id_ops_app;

-- ─── designer_metrics ───────────────────────────────────────────────────
CREATE TABLE designer_metrics (
  firm_id                      uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  user_id                      uuid NOT NULL,
  computed_at                  timestamptz NOT NULL DEFAULT now(),
  active_project_count         integer NOT NULL DEFAULT 0,
  quote_count_30d              integer NOT NULL DEFAULT 0,
  quote_win_rate_bps           integer,
  avg_quoted_margin_bps        integer,
  avg_lead_to_quote_days       text,
  revenue_attributable_cents   bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (firm_id, user_id)
);
ALTER TABLE designer_metrics ADD CONSTRAINT designer_metrics_user_firm_fkey
  FOREIGN KEY (user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE CASCADE;
ALTER TABLE designer_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE designer_metrics FORCE ROW LEVEL SECURITY;
CREATE POLICY designer_metrics_select ON designer_metrics FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY designer_metrics_insert ON designer_metrics FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY designer_metrics_update ON designer_metrics FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY designer_metrics_delete ON designer_metrics FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON designer_metrics TO id_ops_app;

-- ─── project_daily_logs ─────────────────────────────────────────────────
CREATE TABLE project_daily_logs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id            uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id         uuid NOT NULL,
  log_date           date NOT NULL,
  author_user_id     uuid,
  weather            text CHECK (weather IS NULL OR length(weather) <= 100),
  workers_on_site    integer CHECK (workers_on_site IS NULL OR workers_on_site BETWEEN 0 AND 500),
  trades_present     text[] NOT NULL DEFAULT ARRAY[]::text[],
  work_description   text NOT NULL CHECK (length(work_description) BETWEEN 1 AND 5000),
  issues             text CHECK (issues IS NULL OR length(issues) <= 2000),
  photos             jsonb NOT NULL DEFAULT '[]'::jsonb,
  hours_worked       text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, project_id, log_date)
);
ALTER TABLE project_daily_logs ADD CONSTRAINT project_daily_logs_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE project_daily_logs ADD CONSTRAINT project_daily_logs_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE project_daily_logs ADD CONSTRAINT project_daily_logs_author_firm_fkey
  FOREIGN KEY (author_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

CREATE INDEX project_daily_logs_project_date_idx ON project_daily_logs(firm_id, project_id, log_date DESC);
CREATE INDEX project_daily_logs_date_idx          ON project_daily_logs(firm_id, log_date DESC);

ALTER TABLE project_daily_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_daily_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY project_daily_logs_select ON project_daily_logs FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY project_daily_logs_insert ON project_daily_logs FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY project_daily_logs_update ON project_daily_logs FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY project_daily_logs_delete ON project_daily_logs FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON project_daily_logs TO id_ops_app;

-- purchase_orders.project_id link already present (added in 0001_future_workflows.sql
-- with the composite FK added in 0002). The 3A.3 brief assumed it was missing;
-- audit confirms it exists as NOT NULL. No change needed.
