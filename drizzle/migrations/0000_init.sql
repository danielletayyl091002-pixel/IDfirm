-- 0000_init.sql
-- Hand-written migration. RLS policies cannot be expressed by drizzle-kit generate.
-- Executed by scripts/migrate.ts inside a single transaction.

-- =========================================================================
-- Extensions
-- =========================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- =========================================================================
-- Auth helper: the Phase 1 swap-point.
-- Returns the active firm_id from a session GUC set via SET LOCAL app.firm_id.
-- Returns NULL when unset — policies that reference it deny by default
-- because `uuid = NULL` evaluates to NULL (not TRUE).
-- Phase 2 swap: replace the function body with
--   RETURN (current_setting('request.jwt.claims', true)::jsonb ->> 'firm_id')::uuid;
-- No policy changes required.
-- =========================================================================
-- Must return NULL (never raise) for any non-UUID value, so that
-- unauthenticated / misconfigured sessions deny-by-default rather than
-- surfacing an internal error to the caller.
CREATE OR REPLACE FUNCTION current_firm_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  raw_value text;
BEGIN
  raw_value := current_setting('app.firm_id', true);
  IF raw_value IS NULL OR raw_value = '' THEN
    RETURN NULL;
  END IF;
  BEGIN
    RETURN raw_value::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN NULL;
  END;
END;
$$;

COMMENT ON FUNCTION current_firm_id() IS
  'Phase 1: reads app.firm_id GUC. Phase 2: swap body to read auth.jwt()->firm_id. Returns NULL on unset, empty, or malformed input so policies deny by default — never raises.';

-- =========================================================================
-- Enums
-- =========================================================================
CREATE TYPE user_role AS ENUM ('owner', 'designer', 'admin');
CREATE TYPE property_type AS ENUM ('hdb', 'condo', 'landed', 'commercial');
CREATE TYPE lead_status AS ENUM ('new', 'qualified', 'quoted', 'won', 'lost');
CREATE TYPE lead_source AS ENUM ('web', 'whatsapp', 'referral', 'other');
CREATE TYPE project_status AS ENUM ('active', 'on_hold', 'completed', 'cancelled');
CREATE TYPE quote_status AS ENUM ('draft', 'sent', 'viewed', 'accepted', 'rejected');
CREATE TYPE contract_status AS ENUM ('draft', 'sent', 'signed');
CREATE TYPE invoice_type AS ENUM ('deposit', 'progress', 'final');
CREATE TYPE invoice_status AS ENUM ('draft', 'sent', 'paid');
CREATE TYPE labor_unit AS ENUM ('per_sqft', 'per_day', 'lump_sum');
CREATE TYPE memory_source_type AS ENUM ('quote', 'contract', 'project_note');
CREATE TYPE portal_event_type AS ENUM ('viewed', 'commented', 'accepted', 'rejected');

-- =========================================================================
-- Tables
-- =========================================================================
CREATE TABLE firms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  uen text,
  casetrust_number text,
  gst_registered boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  email text NOT NULL,
  name text NOT NULL,
  role user_role NOT NULL DEFAULT 'designer',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, email)
);
CREATE INDEX users_firm_id_idx ON users(firm_id);

CREATE TABLE clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  address text,
  pdpa_consent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX clients_firm_id_idx ON clients(firm_id);

CREATE TABLE leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  source lead_source NOT NULL DEFAULT 'web',
  raw_input jsonb NOT NULL,
  property_type property_type,
  scope_summary text,
  budget_band_min_cents integer,
  budget_band_max_cents integer,
  timeline text,
  status lead_status NOT NULL DEFAULT 'new',
  qualified_at timestamptz,
  assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX leads_firm_id_idx ON leads(firm_id);

CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES leads(id) ON DELETE SET NULL,
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  name text NOT NULL,
  property_address text,
  status project_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX projects_firm_id_idx ON projects(firm_id);

CREATE TABLE material_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  category text NOT NULL,
  sku text,
  description text NOT NULL,
  unit text NOT NULL,
  unit_cost_cents integer NOT NULL,
  markup_pct_bps integer NOT NULL DEFAULT 3000,
  vendor text,
  lead_time_days integer,
  hdb_approved boolean NOT NULL DEFAULT false,
  tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX material_items_firm_id_idx ON material_items(firm_id);

CREATE TABLE labor_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  trade text NOT NULL,
  rate_cents integer NOT NULL,
  unit labor_unit NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX labor_rates_firm_id_idx ON labor_rates(firm_id);

CREATE TABLE quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  status quote_status NOT NULL DEFAULT 'draft',
  subtotal_cents integer NOT NULL DEFAULT 0,
  gst_cents integer NOT NULL DEFAULT 0,
  total_cents integer NOT NULL DEFAULT 0,
  margin_pct_bps integer NOT NULL DEFAULT 0,
  generated_by_agent boolean NOT NULL DEFAULT false,
  pdf_url text,
  portal_token text UNIQUE,
  sent_at timestamptz,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quotes_firm_id_idx ON quotes(firm_id);
CREATE INDEX quotes_project_id_idx ON quotes(project_id);

CREATE TABLE quote_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  quote_id uuid NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  position integer NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  qty integer NOT NULL,
  unit text NOT NULL,
  unit_price_cents integer NOT NULL,
  total_cents integer NOT NULL,
  is_variation boolean NOT NULL DEFAULT false,
  source_material_id uuid REFERENCES material_items(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quote_line_items_quote_id_idx ON quote_line_items(quote_id);

CREATE TABLE contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  quote_id uuid NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  status contract_status NOT NULL DEFAULT 'draft',
  signed_at timestamptz,
  pdf_url text,
  terms_version text NOT NULL DEFAULT 'v1',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contracts_firm_id_idx ON contracts(firm_id);

CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type invoice_type NOT NULL,
  amount_cents integer NOT NULL,
  gst_cents integer NOT NULL,
  total_cents integer NOT NULL,
  status invoice_status NOT NULL DEFAULT 'draft',
  due_date timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invoices_firm_id_idx ON invoices(firm_id);

CREATE TABLE client_portal_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  quote_id uuid NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  event_type portal_event_type NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX client_portal_events_quote_id_idx ON client_portal_events(quote_id);

CREATE TABLE memory_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  source_type memory_source_type NOT NULL,
  source_id uuid NOT NULL,
  content text NOT NULL,
  embedding vector(1536),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memory_chunks_firm_id_idx ON memory_chunks(firm_id);

CREATE TABLE agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  agent_name text NOT NULL,
  input jsonb NOT NULL,
  output jsonb,
  tokens_used integer,
  cost_usd_micros integer,
  duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_runs_firm_id_idx ON agent_runs(firm_id);

-- =========================================================================
-- Row-Level Security
--
-- FORCE ROW LEVEL SECURITY applies policies even to the table owner,
-- so a single Neon connection role is sufficient. Every policy references
-- current_firm_id() — never current_setting() directly — so swapping Phase 1
-- GUC-based auth for Phase 2 auth.jwt() is a one-function change.
--
-- Policy shape rationale:
--   firms:  self-referential (id = current_firm_id()) — a firm sees itself only.
--   others: firm_id = current_firm_id() — scoped to the caller's firm.
-- No USING (true) shortcuts. No anonymous/bypass policies.
-- =========================================================================

ALTER TABLE firms ENABLE ROW LEVEL SECURITY;
ALTER TABLE firms FORCE ROW LEVEL SECURITY;
CREATE POLICY firms_select ON firms FOR SELECT USING (id = current_firm_id());
CREATE POLICY firms_insert ON firms FOR INSERT WITH CHECK (id = current_firm_id());
CREATE POLICY firms_update ON firms FOR UPDATE USING (id = current_firm_id()) WITH CHECK (id = current_firm_id());
CREATE POLICY firms_delete ON firms FOR DELETE USING (id = current_firm_id());

-- Macro-free expansion — every firm-scoped table gets the same four policies,
-- spelled out explicitly for auditability.
DO $$
DECLARE
  tbl text;
  firm_scoped_tables text[] := ARRAY[
    'users','clients','leads','projects','material_items','labor_rates',
    'quotes','quote_line_items','contracts','invoices',
    'client_portal_events','memory_chunks','agent_runs'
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
