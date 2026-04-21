-- 0010_reporting.sql — reporting suite foundation.
-- No new tables. Hot-path indexes + seed 5 built-in global report defs.

-- =========================================================================
-- Hot-path indexes for report aggregations.
-- events: reports slice by firm_id + subject_type + occurred_at DESC.
-- quotes, invoices, leads: per-firm status/date lookups.
-- =========================================================================
CREATE INDEX IF NOT EXISTS events_firm_subject_occurred_idx
  ON events(firm_id, subject_type, occurred_at DESC);
CREATE INDEX IF NOT EXISTS quotes_firm_status_created_idx
  ON quotes(firm_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS invoices_firm_status_due_idx
  ON invoices(firm_id, status, due_date);
CREATE INDEX IF NOT EXISTS leads_firm_status_created_idx
  ON leads(firm_id, status, created_at DESC);

-- =========================================================================
-- Seed 5 global report definitions (firm_id = NULL). Tenants read these;
-- they cannot write to them — bespoke RLS in 0001 enforces that.
-- =========================================================================
INSERT INTO report_definitions (firm_id, name, spec) VALUES
  (NULL, 'pipeline',              '{"key":"pipeline","description":"Leads funnel + conversion rates + days-in-stage"}'::jsonb),
  (NULL, 'quote_win_rate',        '{"key":"quote_win_rate","description":"Sent vs accepted vs rejected, by property_type + month"}'::jsonb),
  (NULL, 'ar_aging',              '{"key":"ar_aging","description":"Unpaid invoices bucketed by days-overdue"}'::jsonb),
  (NULL, 'project_margin',        '{"key":"project_margin","description":"Quoted vs actual margin per accepted quote"}'::jsonb),
  (NULL, 'designer_productivity', '{"key":"designer_productivity","description":"Per-designer quote counts + avg turnaround"}'::jsonb)
ON CONFLICT DO NOTHING;
