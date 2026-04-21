-- 0001_future_workflows.sql
-- Schema scaffolding for Phase 2+ workflows: AP automation, document
-- ingestion, integrations/reporting. No app code reads or writes these
-- tables in Phase 1 — they exist so the lead/quote schema can be locked
-- without future migrations rearranging foundations.

-- =========================================================================
-- Enums
-- =========================================================================
CREATE TYPE po_status AS ENUM ('draft','sent','acknowledged','partial','fulfilled','cancelled');
CREATE TYPE grn_condition AS ENUM ('ok','damaged','short','over');
CREATE TYPE supplier_invoice_status AS ENUM ('received','matching','matched','discrepancy','approved','paid');
CREATE TYPE payment_run_status AS ENUM ('draft','scheduled','processing','completed','failed','cancelled');
CREATE TYPE payment_run_item_status AS ENUM ('pending','paid','failed','skipped');
CREATE TYPE doc_source_channel AS ENUM ('email','whatsapp','upload','drive','api');
CREATE TYPE doc_routing_status AS ENUM ('pending','routed','failed','manual');
CREATE TYPE ingestion_channel_type AS ENUM ('email','whatsapp','drive','api');
CREATE TYPE integration_provider AS ENUM ('xero','hubspot','shopify','plaid','stripe','hitpay','other');
CREATE TYPE integration_status AS ENUM ('connected','disconnected','error','pending');
CREATE TYPE sync_run_status AS ENUM ('running','completed','failed');
CREATE TYPE metric_period_type AS ENUM ('daily','weekly','monthly','quarterly','yearly');

-- =========================================================================
-- AP Automation: vendors, POs, GRNs, supplier invoices, payment runs
-- =========================================================================

CREATE TABLE vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  name text NOT NULL,
  uen text,
  gst_registered boolean NOT NULL DEFAULT false,
  payment_terms_days integer NOT NULL DEFAULT 30,
  bank_account bytea,                -- app-level envelope-encrypted; see lib/crypto (Phase 2)
  contact_email text,
  xero_contact_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vendors_firm_id_idx ON vendors(firm_id);
COMMENT ON COLUMN vendors.bank_account IS 'App-level envelope-encrypted. Phase 2: lib/crypto handles sealing/opening.';

CREATE TABLE purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  vendor_id uuid NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  status po_status NOT NULL DEFAULT 'draft',
  total_cents integer NOT NULL DEFAULT 0,
  gst_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'SGD' CHECK (char_length(currency) = 3),
  issued_at timestamptz,
  expected_delivery_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX purchase_orders_firm_id_idx ON purchase_orders(firm_id);
CREATE INDEX purchase_orders_project_id_idx ON purchase_orders(project_id);
CREATE INDEX purchase_orders_vendor_id_idx ON purchase_orders(vendor_id);

CREATE TABLE po_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  po_id uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  description text NOT NULL,
  qty integer NOT NULL,
  unit text NOT NULL,
  unit_price_cents integer NOT NULL,
  total_cents integer NOT NULL,
  matched_invoice_line_id uuid,      -- FK added after supplier_invoice_line_items below
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX po_line_items_po_id_idx ON po_line_items(po_id);

CREATE TABLE goods_received_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  po_id uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE RESTRICT,
  received_at timestamptz NOT NULL DEFAULT now(),
  received_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  condition_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX goods_received_notes_firm_id_idx ON goods_received_notes(firm_id);
CREATE INDEX goods_received_notes_po_id_idx ON goods_received_notes(po_id);

CREATE TABLE grn_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  grn_id uuid NOT NULL REFERENCES goods_received_notes(id) ON DELETE CASCADE,
  po_line_id uuid NOT NULL REFERENCES po_line_items(id) ON DELETE RESTRICT,
  qty_received integer NOT NULL,
  condition grn_condition NOT NULL DEFAULT 'ok',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX grn_line_items_grn_id_idx ON grn_line_items(grn_id);

-- Forward-declared in enum above; documents/source reference comes from 0002.
-- For now source_document_id is a free uuid (no FK) so we don't force an
-- order with the documents table below. Add FK in a follow-up migration if
-- desired once semantics are fixed.
CREATE TABLE supplier_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  vendor_id uuid NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  po_id uuid REFERENCES purchase_orders(id) ON DELETE SET NULL,
  status supplier_invoice_status NOT NULL DEFAULT 'received',
  invoice_number text NOT NULL,
  invoice_date date NOT NULL,
  due_date date,
  total_cents integer NOT NULL,
  gst_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'SGD' CHECK (char_length(currency) = 3),
  source_document_id uuid,
  extracted_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  match_confidence integer CHECK (match_confidence IS NULL OR (match_confidence BETWEEN 0 AND 100)),
  discrepancy_reason text,
  xero_invoice_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, vendor_id, invoice_number)
);
CREATE INDEX supplier_invoices_firm_id_idx ON supplier_invoices(firm_id);
CREATE INDEX supplier_invoices_vendor_id_idx ON supplier_invoices(vendor_id);

CREATE TABLE supplier_invoice_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  supplier_invoice_id uuid NOT NULL REFERENCES supplier_invoices(id) ON DELETE CASCADE,
  description text NOT NULL,
  qty integer NOT NULL,
  unit text NOT NULL,
  unit_price_cents integer NOT NULL,
  total_cents integer NOT NULL,
  matched_po_line_id uuid REFERENCES po_line_items(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX supplier_invoice_line_items_si_id_idx ON supplier_invoice_line_items(supplier_invoice_id);

-- Now wire po_line_items.matched_invoice_line_id to the supplier table.
ALTER TABLE po_line_items
  ADD CONSTRAINT po_line_items_matched_invoice_line_fk
  FOREIGN KEY (matched_invoice_line_id)
  REFERENCES supplier_invoice_line_items(id) ON DELETE SET NULL;

CREATE TABLE payment_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  scheduled_for timestamptz NOT NULL,
  status payment_run_status NOT NULL DEFAULT 'draft',
  total_cents integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_runs_firm_id_idx ON payment_runs(firm_id);

CREATE TABLE payment_run_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  payment_run_id uuid NOT NULL REFERENCES payment_runs(id) ON DELETE CASCADE,
  supplier_invoice_id uuid NOT NULL REFERENCES supplier_invoices(id) ON DELETE RESTRICT,
  amount_cents integer NOT NULL,
  status payment_run_item_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_run_items_pr_id_idx ON payment_run_items(payment_run_id);

-- =========================================================================
-- Document-to-System ingestion
-- =========================================================================

CREATE TABLE ingestion_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  channel_type ingestion_channel_type NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ingestion_sources_firm_id_idx ON ingestion_sources(firm_id);

CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  source_channel doc_source_channel NOT NULL,
  ingestion_source_id uuid REFERENCES ingestion_sources(id) ON DELETE SET NULL,
  storage_path text NOT NULL,                 -- path in firm-scoped Supabase bucket
  mime_type text,
  size_bytes integer,
  sha256 text,
  original_filename text,
  received_at timestamptz NOT NULL DEFAULT now(),
  classifier_result jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {doc_type, confidence, suggested_routing}
  routing_status doc_routing_status NOT NULL DEFAULT 'pending',
  routed_to jsonb NOT NULL DEFAULT '[]'::jsonb,           -- array of {system, entity_type, entity_id}
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_firm_id_idx ON documents(firm_id);
CREATE INDEX documents_routing_status_idx ON documents(firm_id, routing_status);

-- =========================================================================
-- Reporting & integrations
-- =========================================================================

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  name text NOT NULL,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  subject_type text,                         -- 'quote', 'invoice', 'po', ...
  subject_id uuid,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_firm_id_occurred_idx ON events(firm_id, occurred_at DESC);
CREATE INDEX events_subject_idx ON events(firm_id, subject_type, subject_id);

CREATE TABLE integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  provider integration_provider NOT NULL,
  status integration_status NOT NULL DEFAULT 'pending',
  credentials jsonb NOT NULL DEFAULT '{}'::jsonb,  -- app-level envelope-encrypted, see lib/crypto (Phase 2)
  last_synced_at timestamptz,
  sync_cursor text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, provider)
);
CREATE INDEX integrations_firm_id_idx ON integrations(firm_id);
COMMENT ON COLUMN integrations.credentials IS 'App-level envelope-encrypted. Phase 2: lib/crypto handles sealing/opening.';

CREATE TABLE sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  integration_id uuid NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  status sync_run_status NOT NULL DEFAULT 'running',
  records_synced integer NOT NULL DEFAULT 0,
  error text
);
CREATE INDEX sync_runs_integration_id_idx ON sync_runs(integration_id);
CREATE INDEX sync_runs_firm_id_idx ON sync_runs(firm_id);

CREATE TABLE metrics_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  metric_key text NOT NULL,
  period_type metric_period_type NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  value jsonb NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, metric_key, period_type, period_start)
);
CREATE INDEX metrics_snapshots_firm_metric_idx ON metrics_snapshots(firm_id, metric_key, period_start DESC);

-- firm_id NULLABLE: global report templates are shared across tenants,
-- but only tenants can create/update their own definitions. Policy below
-- is bespoke — not driven by the DO-block loop.
CREATE TABLE report_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid REFERENCES firms(id) ON DELETE CASCADE,
  name text NOT NULL,
  spec jsonb NOT NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX report_definitions_firm_id_idx ON report_definitions(firm_id);

CREATE TABLE report_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  definition_id uuid NOT NULL REFERENCES report_definitions(id) ON DELETE CASCADE,
  run_at timestamptz NOT NULL DEFAULT now(),
  output_url text,
  delivered_to jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX report_runs_firm_id_idx ON report_runs(firm_id);

-- =========================================================================
-- RLS — uniform loop for the 20 new firm-scoped tables,
-- plus a bespoke policy for report_definitions (nullable firm_id).
-- =========================================================================

DO $$
DECLARE
  tbl text;
  firm_scoped_tables text[] := ARRAY[
    'vendors','purchase_orders','po_line_items','goods_received_notes','grn_line_items',
    'supplier_invoices','supplier_invoice_line_items','payment_runs','payment_run_items',
    'ingestion_sources','documents','events',
    'integrations','sync_runs','metrics_snapshots','report_runs'
  ];
BEGIN
  FOREACH tbl IN ARRAY firm_scoped_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format($p$CREATE POLICY %I_select ON %I FOR SELECT USING (firm_id = current_firm_id())$p$, tbl, tbl);
    EXECUTE format($p$CREATE POLICY %I_insert ON %I FOR INSERT WITH CHECK (firm_id = current_firm_id())$p$, tbl, tbl);
    EXECUTE format($p$CREATE POLICY %I_update ON %I FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id())$p$, tbl, tbl);
    EXECUTE format($p$CREATE POLICY %I_delete ON %I FOR DELETE USING (firm_id = current_firm_id())$p$, tbl, tbl);
  END LOOP;
END $$;

-- report_definitions: nullable firm_id for global templates.
-- SELECT — own rows + global templates.
-- INSERT/UPDATE/DELETE — own rows only; globals are admin-only, inserted
-- out-of-band (e.g., by a future admin migration) and not writable by tenants.
ALTER TABLE report_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_definitions FORCE ROW LEVEL SECURITY;
CREATE POLICY report_definitions_select ON report_definitions
  FOR SELECT USING (firm_id IS NULL OR firm_id = current_firm_id());
CREATE POLICY report_definitions_insert ON report_definitions
  FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY report_definitions_update ON report_definitions
  FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY report_definitions_delete ON report_definitions
  FOR DELETE USING (firm_id = current_firm_id());
