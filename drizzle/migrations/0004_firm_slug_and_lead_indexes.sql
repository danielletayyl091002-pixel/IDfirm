-- 0004_firm_slug_and_lead_indexes.sql
-- Public intake forms live at /intake/[slug]. Add firms.slug + backfill.
-- Also index raw_input->>name / email for lead search performance.

ALTER TABLE firms ADD COLUMN slug text;

UPDATE firms SET slug = 'alpha-interiors'      WHERE id = '11111111-1111-1111-1111-111111111111';
UPDATE firms SET slug = 'bravo-design-studio'  WHERE id = '22222222-2222-2222-2222-222222222222';

-- If any firm still lacks a slug, generate one from lowercased name.
UPDATE firms SET slug = regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g') WHERE slug IS NULL;

ALTER TABLE firms ALTER COLUMN slug SET NOT NULL;
ALTER TABLE firms ADD CONSTRAINT firms_slug_key UNIQUE (slug);
CREATE INDEX firms_slug_idx ON firms(slug);

-- Lead search indexes: name / email inside raw_input.
CREATE INDEX leads_raw_input_name_idx  ON leads ((lower(raw_input->>'name')));
CREATE INDEX leads_raw_input_email_idx ON leads ((lower(raw_input->>'email')));

-- Grants for the app role so new columns/indexes are reachable.
GRANT SELECT, INSERT, UPDATE, DELETE ON firms TO id_ops_app;
