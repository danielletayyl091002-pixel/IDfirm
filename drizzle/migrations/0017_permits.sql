-- 0017_permits.sql
-- Slice 3D.1 — HDB + BCA permit workflow.
--
-- Two enums (permit_type, permit_status), four tables:
--   permits                  : firm-scoped lifecycle row, one per project x permit_type.
--   permit_requirements      : detection rules. firm_id NULLABLE for global defaults.
--   permit_form_templates    : global, NOT firm-scoped (no RLS).
--   permit_events            : append-only audit, composite FK to permits.
--
-- RLS: enable on permits + permit_events (firm-scoped uniform policy).
--      permit_requirements has bespoke (firm_id IS NULL OR firm_id = current_firm_id()).
--      permit_form_templates: no RLS — global read.
--
-- Composite FKs use the PG15+ ON DELETE SET NULL (col_list) syntax (matches 0016).

BEGIN;

-- ─── enums ──────────────────────────────────────────────────────────────
CREATE TYPE permit_type AS ENUM (
  'hdb_renovation_permit',
  'hdb_permit_to_renovate',
  'bca_building_plan',
  'bca_building_works',
  'mcst_approval',
  'other'
);

CREATE TYPE permit_status AS ENUM (
  'not_required',
  'required_not_started',
  'drafting',
  'pending_internal_review',
  'submitted',
  'approved',
  'approved_with_conditions',
  'rejected',
  'resubmitted',
  'expired',
  'cancelled'
);

-- ─── permits ───────────────────────────────────────────────────────────
CREATE TABLE permits (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id          uuid NOT NULL,
  permit_type         permit_type NOT NULL,
  status              permit_status NOT NULL DEFAULT 'required_not_started',
  rationale           text,
  triggering_scope_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  lead_time_days      integer,
  -- form lifecycle
  form_template_id    uuid,
  form_data           jsonb NOT NULL DEFAULT '{"values":{},"autofilled":{}}'::jsonb,
  -- submission
  submitted_at        timestamptz,
  submitted_by_user_id uuid,
  submission_reference text,
  -- decision
  decided_at          timestamptz,
  expiry_date         date,
  decision_notes      text,
  conditions          text,
  -- audit
  created_by_user_id  uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE permits ADD CONSTRAINT permits_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE permits ADD CONSTRAINT permits_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE permits ADD CONSTRAINT permits_submitter_firm_fkey
  FOREIGN KEY (submitted_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (submitted_by_user_id);
ALTER TABLE permits ADD CONSTRAINT permits_creator_firm_fkey
  FOREIGN KEY (created_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (created_by_user_id);

-- One permit per (project, permit_type) — re-detection upserts by this key.
CREATE UNIQUE INDEX permits_project_type_uniq ON permits(firm_id, project_id, permit_type);
CREATE INDEX permits_status_idx       ON permits(firm_id, status);
CREATE INDEX permits_project_idx      ON permits(firm_id, project_id);
CREATE INDEX permits_expiry_idx       ON permits(firm_id, expiry_date) WHERE expiry_date IS NOT NULL;
CREATE INDEX permits_submitted_idx    ON permits(firm_id, submitted_at) WHERE submitted_at IS NOT NULL;

ALTER TABLE permits ENABLE ROW LEVEL SECURITY;
ALTER TABLE permits FORCE ROW LEVEL SECURITY;
CREATE POLICY permits_select ON permits FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY permits_insert ON permits FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY permits_update ON permits FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY permits_delete ON permits FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON permits TO id_ops_app;

-- ─── permit_requirements (firm_id NULLABLE for global defaults) ────────
CREATE TABLE permit_requirements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id         uuid REFERENCES firms(id) ON DELETE CASCADE,
  property_type   text NOT NULL CHECK (property_type IN ('hdb','condo','landed','commercial','any')),
  permit_type     permit_type NOT NULL,
  scope_keywords  text[] NOT NULL DEFAULT ARRAY[]::text[],
  rationale       text NOT NULL,
  lead_time_days  integer NOT NULL DEFAULT 14,
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX permit_requirements_lookup_idx
  ON permit_requirements(property_type, permit_type, is_active);

ALTER TABLE permit_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE permit_requirements FORCE ROW LEVEL SECURITY;
-- Bespoke: NULL firm_id means global rule, visible to every firm.
CREATE POLICY permit_requirements_select ON permit_requirements FOR SELECT
  USING (firm_id IS NULL OR firm_id = current_firm_id());
CREATE POLICY permit_requirements_insert ON permit_requirements FOR INSERT
  WITH CHECK (firm_id = current_firm_id());
CREATE POLICY permit_requirements_update ON permit_requirements FOR UPDATE
  USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY permit_requirements_delete ON permit_requirements FOR DELETE
  USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON permit_requirements TO id_ops_app;

-- ─── permit_form_templates (global, no RLS) ────────────────────────────
CREATE TABLE permit_form_templates (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permit_type       permit_type NOT NULL,
  version           text NOT NULL DEFAULT 'v1',
  field_definitions jsonb NOT NULL DEFAULT '[]'::jsonb,
  markdown_template text NOT NULL DEFAULT '',
  is_active         boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE permit_form_templates ADD CONSTRAINT permit_form_templates_type_version_uniq
  UNIQUE (permit_type, version);
GRANT SELECT ON permit_form_templates TO id_ops_app;

-- The form_template_id FK can now be wired (deferred-add since templates table is global).
ALTER TABLE permits ADD CONSTRAINT permits_form_template_fkey
  FOREIGN KEY (form_template_id) REFERENCES permit_form_templates(id) ON DELETE SET NULL;

-- ─── permit_events (append-only audit) ─────────────────────────────────
CREATE TABLE permit_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id         uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  permit_id       uuid NOT NULL,
  event_type      text NOT NULL CHECK (event_type IN (
    'detected','status_changed','field_updated','submitted',
    'decision_recorded','expired','cancelled','note_added','override_applied'
  )),
  actor_user_id   uuid,
  payload         jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE permit_events ADD CONSTRAINT permit_events_permit_firm_fkey
  FOREIGN KEY (permit_id, firm_id) REFERENCES permits(id, firm_id) ON DELETE CASCADE;
ALTER TABLE permit_events ADD CONSTRAINT permit_events_actor_firm_fkey
  FOREIGN KEY (actor_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (actor_user_id);

CREATE INDEX permit_events_permit_idx  ON permit_events(firm_id, permit_id, occurred_at DESC);
CREATE INDEX permit_events_firm_idx    ON permit_events(firm_id, occurred_at DESC);

ALTER TABLE permit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE permit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY permit_events_select ON permit_events FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY permit_events_insert ON permit_events FOR INSERT WITH CHECK (firm_id = current_firm_id());
-- No UPDATE/DELETE policies — append-only.
GRANT SELECT, INSERT ON permit_events TO id_ops_app;

-- ─── seed: 10 global permit_requirements rules ─────────────────────────
INSERT INTO permit_requirements (firm_id, property_type, permit_type, scope_keywords, rationale, lead_time_days) VALUES
  (NULL, 'hdb',    'hdb_renovation_permit', ARRAY['hack','demolish','demolition','wall','structural'],
    'HDB Renovation Permit required for hacking, removing or altering walls (incl. non-structural) in HDB flats.', 14),
  (NULL, 'hdb',    'hdb_permit_to_renovate', ARRAY['renovation','plumbing','electrical','flooring','tiling'],
    'HDB Permit to Renovate required before commencing any renovation works in HDB flats.', 7),
  (NULL, 'hdb',    'mcst_approval',         ARRAY['common','corridor','shared','external'],
    'MCST/town-council approval required when works affect common areas or façade.', 14),
  (NULL, 'condo',  'mcst_approval',         ARRAY['demolition','plumbing','electrical','wet works','renovation','flooring'],
    'MCST approval required for renovation works in strata-titled condominium units.', 14),
  (NULL, 'condo',  'bca_building_plan',     ARRAY['structural','load bearing','beam','column','slab'],
    'BCA building plan approval required for structural alterations.', 30),
  (NULL, 'landed', 'bca_building_plan',     ARRAY['extension','addition','a&a','rebuild','demolition','structural'],
    'BCA building plan approval required for additions, alterations, rebuilds in landed property.', 45),
  (NULL, 'landed', 'bca_building_works',    ARRAY['construction','build','erect','foundation'],
    'BCA building works permit required for actual construction stage.', 30),
  (NULL, 'commercial', 'bca_building_plan', ARRAY['fit-out','partition','renovation','tenant'],
    'BCA building plan approval typically required for commercial fit-outs.', 30),
  (NULL, 'commercial', 'bca_building_works', ARRAY['construction','demolition','erect'],
    'BCA building works permit required before commercial construction.', 30),
  (NULL, 'any',    'other',                 ARRAY['heritage','conservation','URA'],
    'Heritage/conservation works may require URA approval — verify with planning authority.', 60);

-- ─── seed: two form templates (HDB + BCA) ──────────────────────────────
INSERT INTO permit_form_templates (permit_type, version, field_definitions, markdown_template) VALUES
  ('hdb_renovation_permit', 'v1',
    '[
      {"key":"applicant_name","label":"Applicant name","type":"text","required":true},
      {"key":"applicant_nric","label":"NRIC / FIN","type":"text","required":true},
      {"key":"property_address","label":"Property address","type":"text","required":true},
      {"key":"flat_type","label":"Flat type","type":"text","required":true},
      {"key":"contractor_name","label":"Renovation contractor","type":"text","required":true},
      {"key":"contractor_licence","label":"HDB Renovation Contractor licence #","type":"text","required":true},
      {"key":"works_summary","label":"Summary of works","type":"textarea","required":true},
      {"key":"start_date","label":"Proposed start date","type":"date","required":true},
      {"key":"end_date","label":"Proposed completion date","type":"date","required":true}
    ]'::jsonb,
    '# HDB Renovation Permit Application

**Applicant:** {{applicant_name}} (NRIC {{applicant_nric}})
**Property:** {{property_address}} ({{flat_type}})
**Contractor:** {{contractor_name}} (Licence {{contractor_licence}})

## Scope of works
{{works_summary}}

## Schedule
Start: {{start_date}}  End: {{end_date}}

I declare that the above is true and the works will comply with HDB renovation guidelines.
'),
  ('bca_building_plan', 'v1',
    '[
      {"key":"qp_name","label":"Qualified person (QP)","type":"text","required":true},
      {"key":"qp_registration","label":"QP registration #","type":"text","required":true},
      {"key":"owner_name","label":"Property owner","type":"text","required":true},
      {"key":"property_address","label":"Property address","type":"text","required":true},
      {"key":"property_type","label":"Property type","type":"text","required":true},
      {"key":"works_description","label":"Description of proposed works","type":"textarea","required":true},
      {"key":"structural_changes","label":"Structural changes","type":"textarea","required":false},
      {"key":"estimated_value_sgd","label":"Estimated value (SGD)","type":"number","required":true}
    ]'::jsonb,
    '# BCA Building Plan Submission

**Qualified Person:** {{qp_name}} (Reg {{qp_registration}})
**Owner:** {{owner_name}}
**Property:** {{property_address}} ({{property_type}})

## Works description
{{works_description}}

## Structural changes
{{structural_changes}}

## Estimated value
SGD {{estimated_value_sgd}}
');

COMMIT;
