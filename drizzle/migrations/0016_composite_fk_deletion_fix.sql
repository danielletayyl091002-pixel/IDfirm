-- 0016_composite_fk_deletion_fix.sql
--
-- Fix the composite-FK SET NULL bug. Every composite FK of the shape
--   (child_col, firm_id) REFERENCES parent(id, firm_id) ON DELETE SET NULL
-- nulls BOTH columns when the parent row is deleted. child.firm_id is NOT
-- NULL on every firm-scoped table except report_definitions, so the NULL
-- write violates NOT NULL and the DELETE on the parent fails; where
-- firm_id were ever nullable it would silently orphan the row from its
-- tenant scope. Neither is acceptable.
--
-- Fix: Postgres 15+ supports `ON DELETE SET NULL (column_list)`. We
-- recreate every affected constraint with the column list restricted to
-- the optional child column, leaving firm_id untouched.
--
-- One exception is semantic, not mechanical:
--   comms_messages.project_id → projects   : the message belongs to the
--     project, not an aside linkable attachment. Switch to CASCADE so the
--     message is deleted with the project (rather than being orphaned
--     from its container).
--
-- report_definitions.created_by is left untouched: firm_id there is
-- NULLABLE by design (global templates), and the original SET NULL
-- semantic is consistent with that nullable tenant column.

BEGIN;

-- =========================================================================
-- migration 0002 originated composite FKs
-- =========================================================================

-- leads.assigned_to → users
ALTER TABLE leads DROP CONSTRAINT leads_assigned_to_firm_fkey;
ALTER TABLE leads ADD CONSTRAINT leads_assigned_to_firm_fkey
  FOREIGN KEY (assigned_to, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (assigned_to);

-- projects.lead_id → leads
ALTER TABLE projects DROP CONSTRAINT projects_lead_id_firm_fkey;
ALTER TABLE projects ADD CONSTRAINT projects_lead_id_firm_fkey
  FOREIGN KEY (lead_id, firm_id) REFERENCES leads(id, firm_id)
  ON DELETE SET NULL (lead_id);

-- quote_line_items.source_material_id → material_items
ALTER TABLE quote_line_items DROP CONSTRAINT quote_line_items_source_material_id_firm_fkey;
ALTER TABLE quote_line_items ADD CONSTRAINT quote_line_items_source_material_id_firm_fkey
  FOREIGN KEY (source_material_id, firm_id) REFERENCES material_items(id, firm_id)
  ON DELETE SET NULL (source_material_id);

-- po_line_items.matched_invoice_line_id → supplier_invoice_line_items
ALTER TABLE po_line_items DROP CONSTRAINT po_line_items_matched_invoice_line_firm_fkey;
ALTER TABLE po_line_items ADD CONSTRAINT po_line_items_matched_invoice_line_firm_fkey
  FOREIGN KEY (matched_invoice_line_id, firm_id) REFERENCES supplier_invoice_line_items(id, firm_id)
  ON DELETE SET NULL (matched_invoice_line_id);

-- goods_received_notes.received_by_user_id → users
ALTER TABLE goods_received_notes DROP CONSTRAINT goods_received_notes_received_by_user_id_firm_fkey;
ALTER TABLE goods_received_notes ADD CONSTRAINT goods_received_notes_received_by_user_id_firm_fkey
  FOREIGN KEY (received_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (received_by_user_id);

-- supplier_invoices.po_id → purchase_orders
ALTER TABLE supplier_invoices DROP CONSTRAINT supplier_invoices_po_id_firm_fkey;
ALTER TABLE supplier_invoices ADD CONSTRAINT supplier_invoices_po_id_firm_fkey
  FOREIGN KEY (po_id, firm_id) REFERENCES purchase_orders(id, firm_id)
  ON DELETE SET NULL (po_id);

-- supplier_invoice_line_items.matched_po_line_id → po_line_items
ALTER TABLE supplier_invoice_line_items DROP CONSTRAINT supplier_invoice_line_items_matched_po_line_id_firm_fkey;
ALTER TABLE supplier_invoice_line_items ADD CONSTRAINT supplier_invoice_line_items_matched_po_line_id_firm_fkey
  FOREIGN KEY (matched_po_line_id, firm_id) REFERENCES po_line_items(id, firm_id)
  ON DELETE SET NULL (matched_po_line_id);

-- documents.ingestion_source_id → ingestion_sources
ALTER TABLE documents DROP CONSTRAINT documents_ingestion_source_id_firm_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_ingestion_source_id_firm_fkey
  FOREIGN KEY (ingestion_source_id, firm_id) REFERENCES ingestion_sources(id, firm_id)
  ON DELETE SET NULL (ingestion_source_id);

-- events.actor_user_id → users
ALTER TABLE events DROP CONSTRAINT events_actor_user_id_firm_fkey;
ALTER TABLE events ADD CONSTRAINT events_actor_user_id_firm_fkey
  FOREIGN KEY (actor_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (actor_user_id);

-- =========================================================================
-- migration 0006 (agent quotation)
-- =========================================================================

-- quotes.agent_run_id → agent_runs
ALTER TABLE quotes DROP CONSTRAINT quotes_agent_run_id_firm_fkey;
ALTER TABLE quotes ADD CONSTRAINT quotes_agent_run_id_firm_fkey
  FOREIGN KEY (agent_run_id, firm_id) REFERENCES agent_runs(id, firm_id)
  ON DELETE SET NULL (agent_run_id);

-- =========================================================================
-- migration 0007 (contracts/invoices agent_run_id)
-- =========================================================================

-- contracts.agent_run_id → agent_runs
ALTER TABLE contracts DROP CONSTRAINT contracts_agent_run_id_firm_fkey;
ALTER TABLE contracts ADD CONSTRAINT contracts_agent_run_id_firm_fkey
  FOREIGN KEY (agent_run_id, firm_id) REFERENCES agent_runs(id, firm_id)
  ON DELETE SET NULL (agent_run_id);

-- =========================================================================
-- migration 0009 (document associations + soft-delete)
-- =========================================================================

-- documents.associated_project_id → projects
ALTER TABLE documents DROP CONSTRAINT documents_assoc_project_firm_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_assoc_project_firm_fkey
  FOREIGN KEY (associated_project_id, firm_id) REFERENCES projects(id, firm_id)
  ON DELETE SET NULL (associated_project_id);

-- documents.associated_vendor_id → vendors
ALTER TABLE documents DROP CONSTRAINT documents_assoc_vendor_firm_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_assoc_vendor_firm_fkey
  FOREIGN KEY (associated_vendor_id, firm_id) REFERENCES vendors(id, firm_id)
  ON DELETE SET NULL (associated_vendor_id);

-- documents.associated_client_id → clients
ALTER TABLE documents DROP CONSTRAINT documents_assoc_client_firm_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_assoc_client_firm_fkey
  FOREIGN KEY (associated_client_id, firm_id) REFERENCES clients(id, firm_id)
  ON DELETE SET NULL (associated_client_id);

-- documents.associated_quote_id → quotes
ALTER TABLE documents DROP CONSTRAINT documents_assoc_quote_firm_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_assoc_quote_firm_fkey
  FOREIGN KEY (associated_quote_id, firm_id) REFERENCES quotes(id, firm_id)
  ON DELETE SET NULL (associated_quote_id);

-- documents.associated_supplier_invoice_id → supplier_invoices
ALTER TABLE documents DROP CONSTRAINT documents_assoc_supplier_invoice_firm_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_assoc_supplier_invoice_firm_fkey
  FOREIGN KEY (associated_supplier_invoice_id, firm_id) REFERENCES supplier_invoices(id, firm_id)
  ON DELETE SET NULL (associated_supplier_invoice_id);

-- documents.deleted_by_user_id → users
ALTER TABLE documents DROP CONSTRAINT documents_deleted_by_firm_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_deleted_by_firm_fkey
  FOREIGN KEY (deleted_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (deleted_by_user_id);

-- =========================================================================
-- migration 0011 (variations + comms)
-- =========================================================================

-- invoices.variation_quote_id → quotes  (variation linking lives on invoices, not change_orders)
ALTER TABLE invoices DROP CONSTRAINT invoices_variation_quote_firm_fkey;
ALTER TABLE invoices ADD CONSTRAINT invoices_variation_quote_firm_fkey
  FOREIGN KEY (variation_quote_id, firm_id) REFERENCES quotes(id, firm_id)
  ON DELETE SET NULL (variation_quote_id);

-- comms_messages.project_id → projects  (CASCADE — semantic fix)
ALTER TABLE comms_messages DROP CONSTRAINT comms_project_firm_fkey;
ALTER TABLE comms_messages ADD CONSTRAINT comms_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id)
  ON DELETE CASCADE;

-- comms_messages.author_user_id → users
ALTER TABLE comms_messages DROP CONSTRAINT comms_author_firm_fkey;
ALTER TABLE comms_messages ADD CONSTRAINT comms_author_firm_fkey
  FOREIGN KEY (author_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (author_user_id);

-- comms_messages.related_quote_id → quotes
ALTER TABLE comms_messages DROP CONSTRAINT comms_quote_firm_fkey;
ALTER TABLE comms_messages ADD CONSTRAINT comms_quote_firm_fkey
  FOREIGN KEY (related_quote_id, firm_id) REFERENCES quotes(id, firm_id)
  ON DELETE SET NULL (related_quote_id);

-- comms_messages.related_contract_id → contracts
ALTER TABLE comms_messages DROP CONSTRAINT comms_contract_firm_fkey;
ALTER TABLE comms_messages ADD CONSTRAINT comms_contract_firm_fkey
  FOREIGN KEY (related_contract_id, firm_id) REFERENCES contracts(id, firm_id)
  ON DELETE SET NULL (related_contract_id);

-- comms_messages.related_invoice_id → invoices
ALTER TABLE comms_messages DROP CONSTRAINT comms_invoice_firm_fkey;
ALTER TABLE comms_messages ADD CONSTRAINT comms_invoice_firm_fkey
  FOREIGN KEY (related_invoice_id, firm_id) REFERENCES invoices(id, firm_id)
  ON DELETE SET NULL (related_invoice_id);

-- =========================================================================
-- migration 0012 (project execution)
-- =========================================================================

-- projects.owner_user_id → users
ALTER TABLE projects DROP CONSTRAINT projects_owner_firm_fkey;
ALTER TABLE projects ADD CONSTRAINT projects_owner_firm_fkey
  FOREIGN KEY (owner_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (owner_user_id);

-- projects.site_supervisor_user_id → users
ALTER TABLE projects DROP CONSTRAINT projects_supervisor_firm_fkey;
ALTER TABLE projects ADD CONSTRAINT projects_supervisor_firm_fkey
  FOREIGN KEY (site_supervisor_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (site_supervisor_user_id);

-- project_milestones.assigned_to_user_id → users
ALTER TABLE project_milestones DROP CONSTRAINT project_milestones_assigned_firm_fkey;
ALTER TABLE project_milestones ADD CONSTRAINT project_milestones_assigned_firm_fkey
  FOREIGN KEY (assigned_to_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (assigned_to_user_id);

-- =========================================================================
-- migration 0013 (polymorphic foundation)
-- =========================================================================

-- notes.author_user_id → users
ALTER TABLE notes DROP CONSTRAINT notes_author_firm_fkey;
ALTER TABLE notes ADD CONSTRAINT notes_author_firm_fkey
  FOREIGN KEY (author_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (author_user_id);

-- notes.deleted_by_user_id → users
ALTER TABLE notes DROP CONSTRAINT notes_deleted_by_firm_fkey;
ALTER TABLE notes ADD CONSTRAINT notes_deleted_by_firm_fkey
  FOREIGN KEY (deleted_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (deleted_by_user_id);

-- tasks.assignee_user_id → users
ALTER TABLE tasks DROP CONSTRAINT tasks_assignee_firm_fkey;
ALTER TABLE tasks ADD CONSTRAINT tasks_assignee_firm_fkey
  FOREIGN KEY (assignee_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (assignee_user_id);

-- tasks.completed_by_user_id → users
ALTER TABLE tasks DROP CONSTRAINT tasks_completer_firm_fkey;
ALTER TABLE tasks ADD CONSTRAINT tasks_completer_firm_fkey
  FOREIGN KEY (completed_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (completed_by_user_id);

-- entity_tags.tagged_by_user_id → users
ALTER TABLE entity_tags DROP CONSTRAINT entity_tags_user_firm_fkey;
ALTER TABLE entity_tags ADD CONSTRAINT entity_tags_user_firm_fkey
  FOREIGN KEY (tagged_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (tagged_by_user_id);

-- =========================================================================
-- migration 0014 (daily logs)
-- =========================================================================

-- project_daily_logs.author_user_id → users
ALTER TABLE project_daily_logs DROP CONSTRAINT project_daily_logs_author_firm_fkey;
ALTER TABLE project_daily_logs ADD CONSTRAINT project_daily_logs_author_firm_fkey
  FOREIGN KEY (author_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (author_user_id);

-- =========================================================================
-- migration 0015 (roles + approvals)
-- =========================================================================

-- users.invited_by_user_id → users (self-ref; user_invites lives on users itself)
ALTER TABLE users DROP CONSTRAINT users_invited_by_firm_fkey;
ALTER TABLE users ADD CONSTRAINT users_invited_by_firm_fkey
  FOREIGN KEY (invited_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (invited_by_user_id);

-- approvals.reviewer_user_id → users
ALTER TABLE approvals DROP CONSTRAINT approvals_reviewer_firm_fkey;
ALTER TABLE approvals ADD CONSTRAINT approvals_reviewer_firm_fkey
  FOREIGN KEY (reviewer_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (reviewer_user_id);

COMMIT;
