-- 0009_document_ingestion.sql — documents table extensions + soft-delete.

-- Source of extracted fields: 'manual' (designer typed) | 'agent' (LLM filled).
-- (extracted_data_source already referenced in lib/db/schema.ts — add it now
-- as a distinct column from classifier_result.)
ALTER TABLE documents ADD COLUMN extracted_data jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE documents ADD COLUMN extracted_data_source text NOT NULL DEFAULT 'manual';

-- Five optional association FKs. Composite (col, firm_id) -> X(id, firm_id)
-- so no cross-firm leakage. Only ONE may be non-null at any time, enforced
-- via CHECK using num_nonnulls().
ALTER TABLE documents ADD COLUMN associated_project_id uuid;
ALTER TABLE documents ADD COLUMN associated_vendor_id uuid;
ALTER TABLE documents ADD COLUMN associated_client_id uuid;
ALTER TABLE documents ADD COLUMN associated_quote_id uuid;
ALTER TABLE documents ADD COLUMN associated_supplier_invoice_id uuid;

ALTER TABLE documents ADD CONSTRAINT documents_single_association
  CHECK (num_nonnulls(
    associated_project_id, associated_vendor_id, associated_client_id,
    associated_quote_id, associated_supplier_invoice_id
  ) <= 1);

ALTER TABLE documents ADD CONSTRAINT documents_assoc_project_firm_fkey
  FOREIGN KEY (associated_project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE SET NULL;
ALTER TABLE documents ADD CONSTRAINT documents_assoc_vendor_firm_fkey
  FOREIGN KEY (associated_vendor_id, firm_id) REFERENCES vendors(id, firm_id) ON DELETE SET NULL;
ALTER TABLE documents ADD CONSTRAINT documents_assoc_client_firm_fkey
  FOREIGN KEY (associated_client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE SET NULL;
ALTER TABLE documents ADD CONSTRAINT documents_assoc_quote_firm_fkey
  FOREIGN KEY (associated_quote_id, firm_id) REFERENCES quotes(id, firm_id) ON DELETE SET NULL;
ALTER TABLE documents ADD CONSTRAINT documents_assoc_supplier_invoice_firm_fkey
  FOREIGN KEY (associated_supplier_invoice_id, firm_id) REFERENCES supplier_invoices(id, firm_id) ON DELETE SET NULL;

-- Soft delete.
ALTER TABLE documents ADD COLUMN deleted_at timestamptz;
ALTER TABLE documents ADD COLUMN deleted_by_user_id uuid;
ALTER TABLE documents ADD CONSTRAINT documents_deleted_by_firm_fkey
  FOREIGN KEY (deleted_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

CREATE INDEX documents_not_deleted_idx ON documents(firm_id) WHERE deleted_at IS NULL;
