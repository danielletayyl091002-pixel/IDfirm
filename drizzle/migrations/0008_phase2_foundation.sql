-- 0008_phase2_foundation.sql — Phase 2 slice 2A foundation.

ALTER TABLE firms ADD COLUMN agent_modes jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE supplier_invoices ADD COLUMN match_source text NOT NULL DEFAULT 'manual';
ALTER TABLE supplier_invoices ADD COLUMN match_result jsonb;

ALTER TABLE invoice_number_sequences RENAME TO number_sequences;
ALTER TABLE number_sequences ADD COLUMN type text NOT NULL DEFAULT 'INV';
ALTER TABLE number_sequences DROP CONSTRAINT invoice_number_sequences_pkey;
ALTER TABLE number_sequences ADD PRIMARY KEY (firm_id, type, year);

ALTER POLICY invoice_number_sequences_select ON number_sequences RENAME TO number_sequences_select;
ALTER POLICY invoice_number_sequences_insert ON number_sequences RENAME TO number_sequences_insert;
ALTER POLICY invoice_number_sequences_update ON number_sequences RENAME TO number_sequences_update;
ALTER POLICY invoice_number_sequences_delete ON number_sequences RENAME TO number_sequences_delete;
ALTER INDEX invoice_number_sequences_firm_idx RENAME TO number_sequences_firm_idx;

GRANT SELECT, INSERT, UPDATE, DELETE ON number_sequences TO id_ops_app;

ALTER TABLE purchase_orders ADD COLUMN po_number text;
ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_firm_po_number_key UNIQUE (firm_id, po_number);
