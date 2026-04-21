-- 0006_agent_quotation.sql
--
-- Changes needed before the Quotation Agent lands:
--
-- (a) Cleanup: normalize PDPA consent onto leads itself (was only in raw_input jsonb).
-- (b) Every agent output has a confidence_score and needs_human_review per BACKLOG
--     Phase 1 rules. Stored on agent_runs; exposed by Zod at the boundary.
-- (c) quotes.agent_run_id for traceability (composite FK to stay firm-scoped).
-- (d) quote_line_items.reasoning + confidence for per-line-item audit trail.
-- (e) At-most-one agent-generated draft per (firm_id, project_id) to prevent
--     concurrent duplicate runs from racing each other.
--
-- Numeric types: confidence stored as integer BPS (0–10000), not numeric —
-- the Phase 1 audit rejects numeric/decimal/real anywhere in schema.

-- =========================================================================
-- (a) leads.pdpa_consent_at — backfill from raw_input
-- =========================================================================
ALTER TABLE leads ADD COLUMN pdpa_consent_at timestamptz;
UPDATE leads
   SET pdpa_consent_at = (raw_input ->> 'pdpaConsentAt')::timestamptz
 WHERE raw_input ? 'pdpaConsentAt';

-- =========================================================================
-- (b) agent_runs: confidence + review flag
-- =========================================================================
ALTER TABLE agent_runs ADD COLUMN confidence_score_bps integer;
ALTER TABLE agent_runs ADD COLUMN needs_human_review boolean NOT NULL DEFAULT false;
ALTER TABLE agent_runs
  ADD CONSTRAINT agent_runs_confidence_range
  CHECK (confidence_score_bps IS NULL OR confidence_score_bps BETWEEN 0 AND 10000);

-- (c) quotes.agent_run_id — composite FK to agent_runs.
-- agent_runs needs UNIQUE(id, firm_id) so the composite FK can resolve.
ALTER TABLE agent_runs ADD CONSTRAINT agent_runs_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE quotes ADD COLUMN agent_run_id uuid;
ALTER TABLE quotes
  ADD CONSTRAINT quotes_agent_run_id_firm_fkey
  FOREIGN KEY (agent_run_id, firm_id)
  REFERENCES agent_runs(id, firm_id)
  ON DELETE SET NULL;

-- =========================================================================
-- (d) quote_line_items: per-line reasoning + confidence
-- =========================================================================
ALTER TABLE quote_line_items ADD COLUMN reasoning text;
ALTER TABLE quote_line_items ADD COLUMN confidence_score_bps integer;
ALTER TABLE quote_line_items
  ADD CONSTRAINT qli_confidence_range
  CHECK (confidence_score_bps IS NULL OR confidence_score_bps BETWEEN 0 AND 10000);

-- =========================================================================
-- (e) Duplicate prevention: one agent-generated draft per project.
-- =========================================================================
CREATE UNIQUE INDEX quotes_one_agent_draft_per_project
  ON quotes(firm_id, project_id)
  WHERE status = 'draft' AND generated_by_agent = true;

-- Grants are already covered by ALTER DEFAULT PRIVILEGES in 0003.
