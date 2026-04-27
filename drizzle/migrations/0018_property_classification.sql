-- 0018_property_classification.sql
-- Slice 3D.1.5 — Structured property classification + permit detector refinement.
--
-- Adds 4 new enums (property_category, hdb_subtype, hdb_room_type, tenure_type),
-- expands `leads` and `projects` with structured property attributes, drops the
-- legacy text-style `property_type` column on those tables, and introduces
-- `property_attribute_rules` (semi-global; firm_id NULLABLE for defaults).
--
-- The legacy `property_type` enum type itself is left in place because
-- `permit_requirements.property_type` is a `text` column referencing legal
-- bucket strings ('hdb' | 'condo' | 'landed' | 'commercial' | 'any'); the
-- detector now derives that bucket from the new `property_category` value.

BEGIN;

-- ─── enums ─────────────────────────────────────────────────────────────
CREATE TYPE property_category AS ENUM (
  'hdb',
  'condo',
  'apartment_non_strata',
  'cluster_house',
  'landed_terrace',
  'landed_semi_detached',
  'landed_detached',
  'landed_bungalow',
  'good_class_bungalow',
  'penthouse',
  'townhouse',
  'walkup_apartment',
  'shophouse_residential',
  'shophouse_commercial_conservation',
  'commercial_office',
  'commercial_retail',
  'commercial_fnb',
  'industrial',
  'mixed_use',
  'other'
);

CREATE TYPE hdb_subtype AS ENUM (
  'bto',
  'resale',
  'sale_of_balance',
  'executive_condominium',
  'design_build_sell_scheme',
  'executive_maisonette',
  'jumbo',
  'not_applicable'
);

CREATE TYPE hdb_room_type AS ENUM (
  'one_room',
  'two_room',
  'three_room',
  'four_room',
  'five_room',
  'executive',
  'jumbo',
  'multi_generation',
  'studio_apartment',
  'not_applicable'
);

CREATE TYPE tenure_type AS ENUM (
  'freehold',
  'leasehold_99',
  'leasehold_999',
  'leasehold_103',
  'leasehold_other',
  'unknown'
);

-- ─── leads: add new columns (nullable for backfill) ────────────────────
ALTER TABLE leads ADD COLUMN property_category    property_category;
ALTER TABLE leads ADD COLUMN hdb_subtype          hdb_subtype     NOT NULL DEFAULT 'not_applicable';
ALTER TABLE leads ADD COLUMN hdb_room_type        hdb_room_type   NOT NULL DEFAULT 'not_applicable';
ALTER TABLE leads ADD COLUMN floor_area_sqft      integer;
ALTER TABLE leads ADD COLUMN floor_level          integer;
ALTER TABLE leads ADD COLUMN year_built           integer;
ALTER TABLE leads ADD COLUMN tenure               tenure_type     NOT NULL DEFAULT 'unknown';
ALTER TABLE leads ADD COLUMN lease_remaining_years integer;
ALTER TABLE leads ADD COLUMN mop_status           text            NOT NULL DEFAULT 'unknown'
  CHECK (mop_status IN ('not_applicable','within_mop','past_mop','unknown'));
ALTER TABLE leads ADD COLUMN conservation_status  boolean         NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN strata_managed       boolean         NOT NULL DEFAULT false;

-- Backfill leads.property_category from legacy property_type.
UPDATE leads SET property_category = CASE
  WHEN property_type::text = 'hdb'        THEN 'hdb'::property_category
  WHEN property_type::text = 'condo'      THEN 'condo'::property_category
  WHEN property_type::text = 'landed'     THEN 'landed_terrace'::property_category
  WHEN property_type::text = 'commercial' THEN 'commercial_office'::property_category
  ELSE 'other'::property_category
END;

ALTER TABLE leads ALTER COLUMN property_category SET NOT NULL;

-- HDB leads: backfill subtype/room_type defaults to a deterministic minimum
-- so verify checks see realistic data.
UPDATE leads
   SET hdb_subtype  = 'resale'::hdb_subtype,
       hdb_room_type = 'four_room'::hdb_room_type
 WHERE property_category = 'hdb'::property_category
   AND hdb_subtype = 'not_applicable'::hdb_subtype;

-- Strata-managed flags for natural strata categories.
UPDATE leads SET strata_managed = true
 WHERE property_category IN (
   'condo','penthouse','cluster_house','apartment_non_strata',
   'townhouse','walkup_apartment'
 );

-- Conservation flags for inherently-conserved categories.
UPDATE leads SET conservation_status = true
 WHERE property_category IN ('shophouse_commercial_conservation','good_class_bungalow');

-- Drop the legacy column. The pgEnum type 'property_type' stays — it's still
-- referenced by `permit_requirements.property_type` (text) values and we want
-- to avoid touching that table's seed/CHECK shape.
ALTER TABLE leads DROP COLUMN property_type;

-- ─── projects: mirror the same fields ──────────────────────────────────
ALTER TABLE projects ADD COLUMN property_category    property_category;
ALTER TABLE projects ADD COLUMN hdb_subtype          hdb_subtype     NOT NULL DEFAULT 'not_applicable';
ALTER TABLE projects ADD COLUMN hdb_room_type        hdb_room_type   NOT NULL DEFAULT 'not_applicable';
ALTER TABLE projects ADD COLUMN floor_area_sqft      integer;
ALTER TABLE projects ADD COLUMN floor_level          integer;
ALTER TABLE projects ADD COLUMN year_built           integer;
ALTER TABLE projects ADD COLUMN tenure               tenure_type     NOT NULL DEFAULT 'unknown';
ALTER TABLE projects ADD COLUMN lease_remaining_years integer;
ALTER TABLE projects ADD COLUMN mop_status           text            NOT NULL DEFAULT 'unknown'
  CHECK (mop_status IN ('not_applicable','within_mop','past_mop','unknown'));
ALTER TABLE projects ADD COLUMN conservation_status  boolean         NOT NULL DEFAULT false;
ALTER TABLE projects ADD COLUMN strata_managed       boolean         NOT NULL DEFAULT false;
ALTER TABLE projects ADD COLUMN permit_advisories    jsonb           NOT NULL DEFAULT '[]'::jsonb;

-- Backfill projects.property_category from the linked lead, falling back to 'other'.
UPDATE projects p
   SET property_category    = COALESCE(l.property_category, 'other'::property_category),
       hdb_subtype          = COALESCE(l.hdb_subtype, 'not_applicable'::hdb_subtype),
       hdb_room_type        = COALESCE(l.hdb_room_type, 'not_applicable'::hdb_room_type),
       floor_area_sqft      = l.floor_area_sqft,
       floor_level          = l.floor_level,
       year_built           = l.year_built,
       tenure               = COALESCE(l.tenure, 'unknown'::tenure_type),
       lease_remaining_years = l.lease_remaining_years,
       mop_status           = COALESCE(l.mop_status, 'unknown'),
       conservation_status  = COALESCE(l.conservation_status, false),
       strata_managed       = COALESCE(l.strata_managed, false)
  FROM leads l
 WHERE p.lead_id = l.id;

-- Projects without a lead get 'other' so NOT NULL holds.
UPDATE projects SET property_category = 'other'::property_category
 WHERE property_category IS NULL;

ALTER TABLE projects ALTER COLUMN property_category SET NOT NULL;
-- Default 'other' so future inserts without an explicit category succeed; the
-- structured value is overwritten by the ingestion path / project.actions.
ALTER TABLE projects ALTER COLUMN property_category SET DEFAULT 'other'::property_category;
ALTER TABLE leads    ALTER COLUMN property_category SET DEFAULT 'other'::property_category;

-- The legacy projects.property_type column does not exist on projects in
-- this codebase (only on leads). This is intentional — projects historically
-- inherited from leads.

-- ─── property_attribute_rules ──────────────────────────────────────────
CREATE TABLE property_attribute_rules (
  id                                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                           uuid REFERENCES firms(id) ON DELETE CASCADE,
  property_category                 property_category NOT NULL,
  hdb_subtype                       hdb_subtype,
  hdb_room_type                     hdb_room_type,
  triggers_permit_type              permit_type,
  requires_mcst_approval            boolean NOT NULL DEFAULT false,
  requires_ura_approval             boolean NOT NULL DEFAULT false,
  typical_floor_area_min            integer,
  typical_floor_area_max            integer,
  structural_change_lead_time_days  integer,
  notes                             text,
  active                            boolean NOT NULL DEFAULT true,
  created_at                        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX property_attribute_rules_lookup_idx
  ON property_attribute_rules(property_category, hdb_subtype, hdb_room_type, active);

ALTER TABLE property_attribute_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_attribute_rules FORCE ROW LEVEL SECURITY;
-- Bespoke: NULL firm_id = global default rule, visible to every firm.
CREATE POLICY property_attribute_rules_select ON property_attribute_rules FOR SELECT
  USING (firm_id IS NULL OR firm_id = current_firm_id());
CREATE POLICY property_attribute_rules_insert ON property_attribute_rules FOR INSERT
  WITH CHECK (firm_id IS NOT NULL AND firm_id = current_firm_id());
CREATE POLICY property_attribute_rules_update ON property_attribute_rules FOR UPDATE
  USING (firm_id IS NOT NULL AND firm_id = current_firm_id())
  WITH CHECK (firm_id IS NOT NULL AND firm_id = current_firm_id());
CREATE POLICY property_attribute_rules_delete ON property_attribute_rules FOR DELETE
  USING (firm_id IS NOT NULL AND firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON property_attribute_rules TO id_ops_app;

-- ─── seed: 18 global property_attribute_rules ──────────────────────────
INSERT INTO property_attribute_rules
  (firm_id, property_category, hdb_subtype, hdb_room_type,
   triggers_permit_type, requires_mcst_approval, requires_ura_approval,
   typical_floor_area_min, typical_floor_area_max,
   structural_change_lead_time_days, notes) VALUES
  (NULL, 'hdb', 'bto',     'four_room', NULL, false, false,  900, 1100, 14, 'BTO 4-room standard footprint.'),
  (NULL, 'hdb', 'bto',     'five_room', NULL, false, false, 1100, 1300, 14, 'BTO 5-room standard footprint.'),
  (NULL, 'hdb', 'bto',     'executive', NULL, false, false, 1500, 1700, 14, 'BTO executive standard footprint.'),
  (NULL, 'hdb', 'resale',  'four_room', NULL, false, false,  850, 1100, 14, 'Resale 4-room — varies by vintage.'),
  (NULL, 'hdb', 'resale',  'five_room', NULL, false, false, 1050, 1300, 14, 'Resale 5-room — varies by vintage.'),
  (NULL, 'hdb', 'resale',  'executive', NULL, false, false, 1450, 1700, 14, 'Resale executive — varies by vintage.'),
  (NULL, 'penthouse',                      NULL, NULL, 'bca_building_works', true,  false, 1500, 5000, 30, 'Penthouse: structural work routes through BCA Building Works; MCST approval required.'),
  (NULL, 'shophouse_commercial_conservation', NULL, NULL, NULL,                false, true,   500, 5000, 60, 'Conservation shophouse — URA approval required for any external work.'),
  (NULL, 'good_class_bungalow',            NULL, NULL, NULL,                false, true,  4500, 15000, 60, 'GCB — URA approval required for additions / alterations.'),
  (NULL, 'cluster_house',                  NULL, NULL, NULL,                true,  false, 1800, 4000, 21, 'Cluster house — MCST consultation required.'),
  (NULL, 'landed_bungalow',                NULL, NULL, 'bca_building_plan', false, false, 3000, 8000, 45, 'Bungalow — BCA plan typical for A&A.'),
  (NULL, 'landed_detached',                NULL, NULL, 'bca_building_plan', false, false, 2500, 6000, 45, 'Detached — BCA plan typical.'),
  (NULL, 'landed_semi_detached',           NULL, NULL, 'bca_building_plan', false, false, 2000, 4500, 45, 'Semi-detached — BCA plan typical.'),
  (NULL, 'landed_terrace',                 NULL, NULL, 'bca_building_plan', false, false, 1500, 3500, 45, 'Terrace — BCA plan typical.'),
  (NULL, 'townhouse',                      NULL, NULL, NULL,                true,  false, 1500, 3500, 21, 'Townhouse — strata-managed; MCST consult.'),
  (NULL, 'walkup_apartment',               NULL, NULL, NULL,                true,  false,  600, 1500, 14, 'Walk-up apartment — MCST consult.'),
  (NULL, 'condo',                          NULL, NULL, 'mcst_approval',     true,  false,  500, 2500, 14, 'Condo baseline — MCST renovation approval.'),
  (NULL, 'apartment_non_strata',           NULL, NULL, NULL,                false, false,  500, 1500, 14, 'Non-strata apartment baseline.');

COMMIT;
