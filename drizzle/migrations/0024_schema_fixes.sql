-- 0024_schema_fixes.sql
--
-- Three schema fixes surfaced by the gap-hunt audit (commit c7936c7):
--
--   (A) Add 'cancelled' to invoice_status enum so invoices can be
--       formally cancelled (previously deletion was the only option,
--       which lost history). Cancellation valid from draft/sent;
--       not from paid (refund is a separate concept, out of scope).
--       AR aging queries exclude cancelled (treat like paid for
--       outstanding totals).
--
--   (B) Add invoices.paid_amount_cents to support partial payments.
--       Previously paid_at IS NULL meant "unpaid", paid_at IS NOT NULL
--       meant "fully paid"; no concept of partial. Now:
--         paid_amount_cents = 0                 → unpaid
--         0 < paid_amount_cents < total_cents   → partial
--         paid_amount_cents >= total_cents      → fully paid (paid_at set)
--       Backfill: existing paid invoices get paid_amount_cents = total_cents
--       to preserve the "paid in full" semantic.
--
--   (C) Extend lead_source enum with 'phone', 'walk_in', 'partner',
--       'social_media', 'print_advertising'. Manual-add lead path
--       (slice leads-add commit 5482593) needs phone/walk_in. Public
--       intake form will surface social_media / print_advertising /
--       partner when "how did you hear about us" is asked.

-- IMPORTANT: ALTER TYPE ... ADD VALUE cannot run inside a transaction
-- block in Postgres < 12. Each ADD VALUE is its own statement.
-- Drizzle wraps migrations in a transaction by default — wrap the type
-- changes in their own block + commit so the DDL settles before the
-- ALTER TABLE backfill that depends on the new value being usable.
-- (Postgres 12+ allows ADD VALUE in transactions; we target PG 15.)

-- (A) invoice_status: add 'cancelled'
ALTER TYPE invoice_status ADD VALUE IF NOT EXISTS 'cancelled';

-- (C) lead_source: add 5 new acquisition channels
ALTER TYPE lead_source ADD VALUE IF NOT EXISTS 'phone';
ALTER TYPE lead_source ADD VALUE IF NOT EXISTS 'walk_in';
ALTER TYPE lead_source ADD VALUE IF NOT EXISTS 'partner';
ALTER TYPE lead_source ADD VALUE IF NOT EXISTS 'social_media';
ALTER TYPE lead_source ADD VALUE IF NOT EXISTS 'print_advertising';

-- (B) invoices.paid_amount_cents
ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS paid_amount_cents bigint NOT NULL DEFAULT 0;

-- Backfill: existing invoices with paid_at set are fully paid.
UPDATE invoices SET paid_amount_cents = total_cents
 WHERE paid_at IS NOT NULL
   AND paid_amount_cents = 0;
