-- 0011_variations_and_comms.sql — Phase 2 close: VO + comms center.

-- =========================================================================
-- Variations on quotes
-- =========================================================================
CREATE TYPE quote_kind AS ENUM ('original', 'variation');
ALTER TYPE invoice_type ADD VALUE IF NOT EXISTS 'variation';

ALTER TABLE quotes ADD COLUMN kind quote_kind NOT NULL DEFAULT 'original';
ALTER TABLE quotes ADD COLUMN parent_quote_id uuid;
ALTER TABLE quotes ADD COLUMN created_by_user_id uuid;

-- ON DELETE CASCADE: variations don't outlive their parent. A SET NULL
-- would try to null firm_id on the child (composite FK semantics), which
-- violates the firm_id NOT NULL constraint.
ALTER TABLE quotes
  ADD CONSTRAINT quotes_parent_quote_firm_fkey
  FOREIGN KEY (parent_quote_id, firm_id) REFERENCES quotes(id, firm_id) ON DELETE CASCADE;
-- Same for created_by: when a user is deleted, we don't want to null their
-- firm_id on the quote. NO ACTION (default) — deletion blocks if a quote
-- still references the user. App-level transfer of ownership is the fix.
ALTER TABLE quotes
  ADD CONSTRAINT quotes_created_by_firm_fkey
  FOREIGN KEY (created_by_user_id, firm_id) REFERENCES users(id, firm_id);

ALTER TABLE quotes ADD CONSTRAINT quotes_variation_requires_parent
  CHECK ((kind = 'original' AND parent_quote_id IS NULL)
      OR (kind = 'variation' AND parent_quote_id IS NOT NULL));

-- =========================================================================
-- invoices.variation_quote_id (composite FK to the VO that produced this invoice)
-- =========================================================================
ALTER TABLE invoices ADD COLUMN variation_quote_id uuid;
ALTER TABLE invoices
  ADD CONSTRAINT invoices_variation_quote_firm_fkey
  FOREIGN KEY (variation_quote_id, firm_id) REFERENCES quotes(id, firm_id) ON DELETE SET NULL;

-- =========================================================================
-- contracts: running contract value = original + all accepted variations
-- =========================================================================
ALTER TABLE contracts ADD COLUMN current_value_cents integer NOT NULL DEFAULT 0;
ALTER TABLE contracts ADD COLUMN current_gst_cents   integer NOT NULL DEFAULT 0;

-- Backfill from the underlying quote at migration time, for contracts that
-- predate this migration. New contracts inserted via the app should set
-- current_value_cents = quote.total_cents at creation time; when the row
-- is missed, the DEFAULT 0 keeps the insert valid and the app repairs it.
UPDATE contracts c SET
  current_value_cents = q.total_cents,
  current_gst_cents   = q.gst_cents
FROM quotes q WHERE c.quote_id = q.id AND c.current_value_cents = 0;

-- =========================================================================
-- UNIQUE(id, firm_id) on contracts + invoices so comms_messages can
-- reference them via composite FK. (0002 added these for many tables but
-- not these two — they weren't targets then.)
-- =========================================================================
ALTER TABLE contracts ADD CONSTRAINT contracts_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE invoices  ADD CONSTRAINT invoices_id_firm_key  UNIQUE (id, firm_id);

-- =========================================================================
-- comms_messages
-- =========================================================================
CREATE TABLE comms_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  project_id uuid,
  direction text NOT NULL CHECK (direction IN ('inbound','outbound')),
  channel text NOT NULL CHECK (channel IN ('portal','email','whatsapp','sms','phone_note')),
  subject text,
  body text NOT NULL,
  author_user_id uuid,
  related_quote_id uuid,
  related_contract_id uuid,
  related_invoice_id uuid,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','delivered','read')),
  sent_at timestamptz,
  external_message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comms_single_relation CHECK (num_nonnulls(related_quote_id, related_contract_id, related_invoice_id) <= 1)
);
CREATE INDEX comms_messages_firm_created_idx ON comms_messages(firm_id, created_at DESC);
CREATE INDEX comms_messages_client_idx       ON comms_messages(firm_id, client_id);
CREATE UNIQUE INDEX comms_messages_external_id_idx
  ON comms_messages(firm_id, external_message_id)
  WHERE external_message_id IS NOT NULL;

-- Composite FKs
ALTER TABLE comms_messages ADD CONSTRAINT comms_client_firm_fkey
  FOREIGN KEY (client_id, firm_id) REFERENCES clients(id, firm_id) ON DELETE CASCADE;
ALTER TABLE comms_messages ADD CONSTRAINT comms_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE SET NULL;
ALTER TABLE comms_messages ADD CONSTRAINT comms_author_firm_fkey
  FOREIGN KEY (author_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;
ALTER TABLE comms_messages ADD CONSTRAINT comms_quote_firm_fkey
  FOREIGN KEY (related_quote_id, firm_id) REFERENCES quotes(id, firm_id) ON DELETE SET NULL;
ALTER TABLE comms_messages ADD CONSTRAINT comms_contract_firm_fkey
  FOREIGN KEY (related_contract_id, firm_id) REFERENCES contracts(id, firm_id) ON DELETE SET NULL;
ALTER TABLE comms_messages ADD CONSTRAINT comms_invoice_firm_fkey
  FOREIGN KEY (related_invoice_id, firm_id) REFERENCES invoices(id, firm_id) ON DELETE SET NULL;

ALTER TABLE comms_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE comms_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY comms_messages_select ON comms_messages FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY comms_messages_insert ON comms_messages FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY comms_messages_update ON comms_messages FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY comms_messages_delete ON comms_messages FOR DELETE USING (firm_id = current_firm_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON comms_messages TO id_ops_app;
