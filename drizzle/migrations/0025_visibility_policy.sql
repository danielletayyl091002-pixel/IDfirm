-- Slice multi-role-audit (B1) — D-C1 horizontal data leak.
--
-- Introduce per-firm visibility model. Default 'firm_open' preserves the
-- current behavior (all firm members see all firm-scoped rows). The
-- 'designer_partitioned' value is reserved for the future per-row scoping
-- pattern (see lib/auth/visibility-policy.md). RLS continues to enforce
-- cross-firm isolation at the row level — this column does not relax that.
--
-- Reverting / activating designer_partitioned: see slice commit body.

ALTER TABLE firms
  ADD COLUMN visibility_model text NOT NULL DEFAULT 'firm_open'
  CHECK (visibility_model IN ('firm_open', 'designer_partitioned'));

COMMENT ON COLUMN firms.visibility_model IS
  'Per-firm visibility policy. firm_open = all firm members see all firm-scoped rows; designer_partitioned (reserved) will scope clients/leads/quotes/invoices/contracts to the viewer per slice multi-role-audit notes. RLS still enforces cross-firm isolation absolutely.';
