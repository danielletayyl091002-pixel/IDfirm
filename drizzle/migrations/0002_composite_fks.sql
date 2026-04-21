-- 0002_composite_fks.sql
--
-- Close the cross-firm FK leak: FK validation runs as the table owner and
-- bypasses RLS, so a single-column FK would allow a child row in Firm A to
-- point at a parent row in Firm B. Every firm-scoped child FK is replaced
-- with a composite (parent_id, firm_id) → (id, firm_id), which is NOT
-- bypassable — the FK itself carries the tenant boundary.
--
-- Prereq: every referenced parent needs UNIQUE (id, firm_id). `id` is
-- already PK (so the (id, firm_id) pair is trivially unique), but the
-- composite UNIQUE is required for the FK's REFERENCES list to resolve.
--
-- Naming: new FK constraints end in `_firm_fkey` to distinguish from the
-- default `_fkey` pg names and to make grep/audit easier.
--
-- report_definitions special case: firm_id is NULLABLE (global templates).
-- report_runs.firm_id is NOT NULL, so a composite FK (definition_id,
-- firm_id) → report_definitions(id, firm_id) with MATCH SIMPLE will
-- *reject* firm-scoped runs pointing at globals (NULL on one side, NOT
-- NULL on the other → no match). This is the chosen option (a): firm runs
-- cannot point at global definitions. If we later need to deliver a
-- tenant-customized run from a global template, the flow is: copy the
-- global's spec into a tenant-owned report_definitions row, then point
-- report_runs at that.

-- =========================================================================
-- 1. UNIQUE (id, firm_id) on every parent referenced from firm-scoped children
-- =========================================================================

-- NB: firms is its own parent in the schema, and firms doesn't have a
-- firm_id column (firms.id IS the tenant id). So nothing references
-- firms(id, firm_id) — all firm_id columns on children reference firms(id).
-- That single-column FK is safe because the *child's* firm_id is what the
-- policy enforces, and the child FK validates against the set of firms.

ALTER TABLE users                       ADD CONSTRAINT users_id_firm_key                       UNIQUE (id, firm_id);
ALTER TABLE clients                     ADD CONSTRAINT clients_id_firm_key                     UNIQUE (id, firm_id);
ALTER TABLE leads                       ADD CONSTRAINT leads_id_firm_key                       UNIQUE (id, firm_id);
ALTER TABLE projects                    ADD CONSTRAINT projects_id_firm_key                    UNIQUE (id, firm_id);
ALTER TABLE material_items              ADD CONSTRAINT material_items_id_firm_key              UNIQUE (id, firm_id);
ALTER TABLE quotes                      ADD CONSTRAINT quotes_id_firm_key                      UNIQUE (id, firm_id);
ALTER TABLE vendors                     ADD CONSTRAINT vendors_id_firm_key                     UNIQUE (id, firm_id);
ALTER TABLE purchase_orders             ADD CONSTRAINT purchase_orders_id_firm_key             UNIQUE (id, firm_id);
ALTER TABLE po_line_items               ADD CONSTRAINT po_line_items_id_firm_key               UNIQUE (id, firm_id);
ALTER TABLE goods_received_notes        ADD CONSTRAINT goods_received_notes_id_firm_key        UNIQUE (id, firm_id);
ALTER TABLE supplier_invoices           ADD CONSTRAINT supplier_invoices_id_firm_key           UNIQUE (id, firm_id);
ALTER TABLE supplier_invoice_line_items ADD CONSTRAINT supplier_invoice_line_items_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE payment_runs                ADD CONSTRAINT payment_runs_id_firm_key                UNIQUE (id, firm_id);
ALTER TABLE ingestion_sources           ADD CONSTRAINT ingestion_sources_id_firm_key           UNIQUE (id, firm_id);
ALTER TABLE integrations                ADD CONSTRAINT integrations_id_firm_key                UNIQUE (id, firm_id);
ALTER TABLE report_definitions          ADD CONSTRAINT report_definitions_id_firm_key          UNIQUE (id, firm_id);

-- =========================================================================
-- 2. Drop the existing single-column FK on every firm-scoped child column,
--    then add the composite (child_col, firm_id) → (id, firm_id).
--
-- Convention: pg names auto-FKs `<table>_<column>_fkey`. Two FKs were
-- declared with explicit names in 0001:
--   po_line_items_matched_invoice_line_fk   (on po_line_items.matched_invoice_line_id)
-- All other FKs use the default convention.
--
-- ON DELETE/UPDATE actions are preserved per the original declarations.
-- =========================================================================

-- leads.assigned_to → users
ALTER TABLE leads DROP CONSTRAINT leads_assigned_to_fkey;
ALTER TABLE leads ADD CONSTRAINT leads_assigned_to_firm_fkey
  FOREIGN KEY (assigned_to, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

-- projects.lead_id → leads
ALTER TABLE projects DROP CONSTRAINT projects_lead_id_fkey;
ALTER TABLE projects ADD CONSTRAINT projects_lead_id_firm_fkey
  FOREIGN KEY (lead_id, firm_id) REFERENCES leads(id, firm_id) ON DELETE SET NULL;

-- projects.client_id → clients
ALTER TABLE projects DROP CONSTRAINT projects_client_id_fkey;
ALTER TABLE projects ADD CONSTRAINT projects_client_id_firm_fkey
  FOREIGN KEY (client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE RESTRICT;

-- quotes.project_id → projects
ALTER TABLE quotes DROP CONSTRAINT quotes_project_id_fkey;
ALTER TABLE quotes ADD CONSTRAINT quotes_project_id_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;

-- quote_line_items.quote_id → quotes
ALTER TABLE quote_line_items DROP CONSTRAINT quote_line_items_quote_id_fkey;
ALTER TABLE quote_line_items ADD CONSTRAINT quote_line_items_quote_id_firm_fkey
  FOREIGN KEY (quote_id, firm_id) REFERENCES quotes(id, firm_id) ON DELETE CASCADE;

-- quote_line_items.source_material_id → material_items
ALTER TABLE quote_line_items DROP CONSTRAINT quote_line_items_source_material_id_fkey;
ALTER TABLE quote_line_items ADD CONSTRAINT quote_line_items_source_material_id_firm_fkey
  FOREIGN KEY (source_material_id, firm_id) REFERENCES material_items(id, firm_id) ON DELETE SET NULL;

-- contracts.quote_id → quotes
ALTER TABLE contracts DROP CONSTRAINT contracts_quote_id_fkey;
ALTER TABLE contracts ADD CONSTRAINT contracts_quote_id_firm_fkey
  FOREIGN KEY (quote_id, firm_id) REFERENCES quotes(id, firm_id) ON DELETE CASCADE;

-- invoices.project_id → projects
ALTER TABLE invoices DROP CONSTRAINT invoices_project_id_fkey;
ALTER TABLE invoices ADD CONSTRAINT invoices_project_id_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;

-- client_portal_events.quote_id → quotes
ALTER TABLE client_portal_events DROP CONSTRAINT client_portal_events_quote_id_fkey;
ALTER TABLE client_portal_events ADD CONSTRAINT client_portal_events_quote_id_firm_fkey
  FOREIGN KEY (quote_id, firm_id) REFERENCES quotes(id, firm_id) ON DELETE CASCADE;

-- purchase_orders.project_id → projects
ALTER TABLE purchase_orders DROP CONSTRAINT purchase_orders_project_id_fkey;
ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_project_id_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE RESTRICT;

-- purchase_orders.vendor_id → vendors
ALTER TABLE purchase_orders DROP CONSTRAINT purchase_orders_vendor_id_fkey;
ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_vendor_id_firm_fkey
  FOREIGN KEY (vendor_id, firm_id) REFERENCES vendors(id, firm_id) ON DELETE RESTRICT;

-- po_line_items.po_id → purchase_orders
ALTER TABLE po_line_items DROP CONSTRAINT po_line_items_po_id_fkey;
ALTER TABLE po_line_items ADD CONSTRAINT po_line_items_po_id_firm_fkey
  FOREIGN KEY (po_id, firm_id) REFERENCES purchase_orders(id, firm_id) ON DELETE CASCADE;

-- po_line_items.matched_invoice_line_id → supplier_invoice_line_items (explicit name in 0001)
ALTER TABLE po_line_items DROP CONSTRAINT po_line_items_matched_invoice_line_fk;
ALTER TABLE po_line_items ADD CONSTRAINT po_line_items_matched_invoice_line_firm_fkey
  FOREIGN KEY (matched_invoice_line_id, firm_id) REFERENCES supplier_invoice_line_items(id, firm_id) ON DELETE SET NULL;

-- goods_received_notes.po_id → purchase_orders
ALTER TABLE goods_received_notes DROP CONSTRAINT goods_received_notes_po_id_fkey;
ALTER TABLE goods_received_notes ADD CONSTRAINT goods_received_notes_po_id_firm_fkey
  FOREIGN KEY (po_id, firm_id) REFERENCES purchase_orders(id, firm_id) ON DELETE RESTRICT;

-- goods_received_notes.received_by_user_id → users
ALTER TABLE goods_received_notes DROP CONSTRAINT goods_received_notes_received_by_user_id_fkey;
ALTER TABLE goods_received_notes ADD CONSTRAINT goods_received_notes_received_by_user_id_firm_fkey
  FOREIGN KEY (received_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

-- grn_line_items.grn_id → goods_received_notes
ALTER TABLE grn_line_items DROP CONSTRAINT grn_line_items_grn_id_fkey;
ALTER TABLE grn_line_items ADD CONSTRAINT grn_line_items_grn_id_firm_fkey
  FOREIGN KEY (grn_id, firm_id) REFERENCES goods_received_notes(id, firm_id) ON DELETE CASCADE;

-- grn_line_items.po_line_id → po_line_items
ALTER TABLE grn_line_items DROP CONSTRAINT grn_line_items_po_line_id_fkey;
ALTER TABLE grn_line_items ADD CONSTRAINT grn_line_items_po_line_id_firm_fkey
  FOREIGN KEY (po_line_id, firm_id) REFERENCES po_line_items(id, firm_id) ON DELETE RESTRICT;

-- supplier_invoices.vendor_id → vendors
ALTER TABLE supplier_invoices DROP CONSTRAINT supplier_invoices_vendor_id_fkey;
ALTER TABLE supplier_invoices ADD CONSTRAINT supplier_invoices_vendor_id_firm_fkey
  FOREIGN KEY (vendor_id, firm_id) REFERENCES vendors(id, firm_id) ON DELETE RESTRICT;

-- supplier_invoices.po_id → purchase_orders
ALTER TABLE supplier_invoices DROP CONSTRAINT supplier_invoices_po_id_fkey;
ALTER TABLE supplier_invoices ADD CONSTRAINT supplier_invoices_po_id_firm_fkey
  FOREIGN KEY (po_id, firm_id) REFERENCES purchase_orders(id, firm_id) ON DELETE SET NULL;

-- supplier_invoice_line_items.supplier_invoice_id → supplier_invoices
ALTER TABLE supplier_invoice_line_items DROP CONSTRAINT supplier_invoice_line_items_supplier_invoice_id_fkey;
ALTER TABLE supplier_invoice_line_items ADD CONSTRAINT supplier_invoice_line_items_supplier_invoice_id_firm_fkey
  FOREIGN KEY (supplier_invoice_id, firm_id) REFERENCES supplier_invoices(id, firm_id) ON DELETE CASCADE;

-- supplier_invoice_line_items.matched_po_line_id → po_line_items
ALTER TABLE supplier_invoice_line_items DROP CONSTRAINT supplier_invoice_line_items_matched_po_line_id_fkey;
ALTER TABLE supplier_invoice_line_items ADD CONSTRAINT supplier_invoice_line_items_matched_po_line_id_firm_fkey
  FOREIGN KEY (matched_po_line_id, firm_id) REFERENCES po_line_items(id, firm_id) ON DELETE SET NULL;

-- payment_run_items.payment_run_id → payment_runs
ALTER TABLE payment_run_items DROP CONSTRAINT payment_run_items_payment_run_id_fkey;
ALTER TABLE payment_run_items ADD CONSTRAINT payment_run_items_payment_run_id_firm_fkey
  FOREIGN KEY (payment_run_id, firm_id) REFERENCES payment_runs(id, firm_id) ON DELETE CASCADE;

-- payment_run_items.supplier_invoice_id → supplier_invoices
ALTER TABLE payment_run_items DROP CONSTRAINT payment_run_items_supplier_invoice_id_fkey;
ALTER TABLE payment_run_items ADD CONSTRAINT payment_run_items_supplier_invoice_id_firm_fkey
  FOREIGN KEY (supplier_invoice_id, firm_id) REFERENCES supplier_invoices(id, firm_id) ON DELETE RESTRICT;

-- documents.ingestion_source_id → ingestion_sources
ALTER TABLE documents DROP CONSTRAINT documents_ingestion_source_id_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_ingestion_source_id_firm_fkey
  FOREIGN KEY (ingestion_source_id, firm_id) REFERENCES ingestion_sources(id, firm_id) ON DELETE SET NULL;

-- events.actor_user_id → users
ALTER TABLE events DROP CONSTRAINT events_actor_user_id_fkey;
ALTER TABLE events ADD CONSTRAINT events_actor_user_id_firm_fkey
  FOREIGN KEY (actor_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

-- sync_runs.integration_id → integrations
ALTER TABLE sync_runs DROP CONSTRAINT sync_runs_integration_id_fkey;
ALTER TABLE sync_runs ADD CONSTRAINT sync_runs_integration_id_firm_fkey
  FOREIGN KEY (integration_id, firm_id) REFERENCES integrations(id, firm_id) ON DELETE CASCADE;

-- report_definitions.created_by → users
-- NB: report_definitions.firm_id is NULLABLE. Under MATCH SIMPLE (Postgres
-- default), a composite FK is not enforced if any referencing column is
-- NULL. That means globals (firm_id = NULL) can carry a created_by uuid
-- that does not point at any user — acceptable because globals are admin-
-- inserted in Phase 2, not user-facing. For tenant-owned definitions
-- (firm_id = current_firm_id()), the FK is enforced normally.
ALTER TABLE report_definitions DROP CONSTRAINT report_definitions_created_by_fkey;
ALTER TABLE report_definitions ADD CONSTRAINT report_definitions_created_by_firm_fkey
  FOREIGN KEY (created_by, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

-- report_runs.definition_id → report_definitions  [bespoke]
-- report_runs.firm_id is NOT NULL; report_definitions.firm_id is nullable.
-- Composite FK with MATCH SIMPLE therefore rejects firm-scoped runs whose
-- target definition has firm_id = NULL (global template). Option (a): to
-- deliver a global template to a tenant, copy it to a tenant-owned
-- definitions row first and point the run at the copy.
ALTER TABLE report_runs DROP CONSTRAINT report_runs_definition_id_fkey;
ALTER TABLE report_runs ADD CONSTRAINT report_runs_definition_id_firm_fkey
  FOREIGN KEY (definition_id, firm_id) REFERENCES report_definitions(id, firm_id) ON DELETE CASCADE;
