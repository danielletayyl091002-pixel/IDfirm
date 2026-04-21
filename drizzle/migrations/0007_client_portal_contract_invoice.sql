-- 0007_client_portal_contract_invoice.sql — Phase 1 closing slice.

ALTER TYPE quote_status ADD VALUE IF NOT EXISTS 'expired';

ALTER TABLE quotes ADD COLUMN portal_token_expires_at timestamptz;
ALTER TABLE quotes ADD COLUMN last_designer_viewed_at timestamptz;

ALTER TABLE firms ADD COLUMN default_deposit_pct_bps integer NOT NULL DEFAULT 2000
  CHECK (default_deposit_pct_bps BETWEEN 0 AND 10000);
ALTER TABLE firms ADD COLUMN invoice_number_prefix text;
ALTER TABLE firms ADD COLUMN casetrust_registered boolean NOT NULL DEFAULT false;

UPDATE firms SET invoice_number_prefix='ALPHA', default_deposit_pct_bps=2000,
  casetrust_registered=true, casetrust_number='CT-2024-ALPHA'
 WHERE id='11111111-1111-1111-1111-111111111111';
UPDATE firms SET invoice_number_prefix='BRAVO', default_deposit_pct_bps=3000,
  casetrust_registered=false, casetrust_number=NULL
 WHERE id='22222222-2222-2222-2222-222222222222';
UPDATE firms SET invoice_number_prefix=UPPER(regexp_replace(SUBSTRING(name FROM 1 FOR 5),'[^A-Za-z]','','g'))
 WHERE invoice_number_prefix IS NULL;
ALTER TABLE firms ALTER COLUMN invoice_number_prefix SET NOT NULL;

ALTER TABLE invoices ADD COLUMN invoice_number text;
ALTER TABLE invoices ADD COLUMN payment_method text;
ALTER TABLE invoices ADD COLUMN payment_reference text;
ALTER TABLE invoices ADD CONSTRAINT invoices_firm_invoice_number_key UNIQUE (firm_id, invoice_number);

ALTER TABLE contracts ADD COLUMN template_version text NOT NULL DEFAULT 'v1';
ALTER TABLE contracts ADD COLUMN signed_by_name text;
ALTER TABLE contracts ADD COLUMN signed_ip inet;
ALTER TABLE contracts ADD COLUMN agent_run_id uuid;
ALTER TABLE contracts ADD CONSTRAINT contracts_agent_run_id_firm_fkey
  FOREIGN KEY (agent_run_id, firm_id) REFERENCES agent_runs(id, firm_id) ON DELETE SET NULL;

CREATE TABLE invoice_number_sequences (
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  year integer NOT NULL,
  next_number integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (firm_id, year)
);
CREATE INDEX invoice_number_sequences_firm_idx ON invoice_number_sequences(firm_id);
ALTER TABLE invoice_number_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_number_sequences FORCE ROW LEVEL SECURITY;
CREATE POLICY invoice_number_sequences_select ON invoice_number_sequences FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY invoice_number_sequences_insert ON invoice_number_sequences FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY invoice_number_sequences_update ON invoice_number_sequences FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY invoice_number_sequences_delete ON invoice_number_sequences FOR DELETE USING (firm_id = current_firm_id());

CREATE TABLE firm_contract_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  version text NOT NULL,
  content_md text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firm_id, version)
);
CREATE INDEX firm_contract_templates_firm_idx ON firm_contract_templates(firm_id);
ALTER TABLE firm_contract_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE firm_contract_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY firm_contract_templates_select ON firm_contract_templates FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY firm_contract_templates_insert ON firm_contract_templates FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY firm_contract_templates_update ON firm_contract_templates FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY firm_contract_templates_delete ON firm_contract_templates FOR DELETE USING (firm_id = current_firm_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON invoice_number_sequences TO id_ops_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON firm_contract_templates TO id_ops_app;
