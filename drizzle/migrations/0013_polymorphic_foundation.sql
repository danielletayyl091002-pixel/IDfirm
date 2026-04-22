-- 0013_polymorphic_foundation.sql
-- Universal polymorphic systems: notes, tasks, tags — attach to ANY firm-
-- scoped entity without per-entity table bloat. Plus a personal tasks
-- inbox (filtered via the tasks table alone, no new inbox table).
--
-- Design decisions:
--   • Polymorphism at the app layer, not DB. entity_type is a CHECK-
--     constrained text enum; entity_id is a uuid with no FK. Insert sites
--     call lib/db/polymorphic.ts validateEntityExists() before write, so a
--     row with a bogus (entity_type, entity_id) combo cannot land. DB-level
--     polymorphic FKs would require per-table join tables or triggers — a
--     much larger change for marginal benefit given RLS already scopes
--     reads to the right firm.
--   • Tasks table doubles as the "my tasks" inbox — no separate inbox table.
--     Index on (firm_id, assignee_user_id, status, due_date) makes the
--     inbox query cheap.
--   • Tags: two tables. `tags` is firm-level (unique case-insensitive name),
--     `entity_tags` is the many-to-many link to polymorphic entities.
--   • Case-insensitive tag uniqueness uses UNIQUE INDEX on lower(name)
--     rather than a generated column, keeping the schema simple.

-- ─── notes ────────────────────────────────────────────────────────────────
CREATE TABLE notes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id          uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  entity_type      text NOT NULL CHECK (entity_type IN (
    'lead','client','project','quote','contract','invoice','vendor',
    'purchase_order','goods_received_note','supplier_invoice','payment_run',
    'document','comms_message','variation','project_milestone'
  )),
  entity_id        uuid NOT NULL,
  author_user_id   uuid,
  body             text NOT NULL CHECK (length(body) <= 10000),
  pinned           boolean NOT NULL DEFAULT false,
  visibility       text NOT NULL DEFAULT 'internal' CHECK (visibility IN ('internal','shared_with_client')),
  deleted_at       timestamptz,
  deleted_by_user_id uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE notes ADD CONSTRAINT notes_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE notes ADD CONSTRAINT notes_author_firm_fkey
  FOREIGN KEY (author_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;
ALTER TABLE notes ADD CONSTRAINT notes_deleted_by_firm_fkey
  FOREIGN KEY (deleted_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

CREATE INDEX notes_entity_idx       ON notes(firm_id, entity_type, entity_id, pinned DESC, created_at DESC);
CREATE INDEX notes_author_idx       ON notes(firm_id, author_user_id, created_at DESC) WHERE author_user_id IS NOT NULL;
-- Full-text search index over body; gin on to_tsvector is cheap + handles
-- English stemming. We don't bother with multilingual configs.
CREATE INDEX notes_body_fts_idx     ON notes USING gin (to_tsvector('english', body)) WHERE deleted_at IS NULL;

ALTER TABLE notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE notes FORCE ROW LEVEL SECURITY;
CREATE POLICY notes_select ON notes FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY notes_insert ON notes FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY notes_update ON notes FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY notes_delete ON notes FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON notes TO id_ops_app;

-- ─── tasks ────────────────────────────────────────────────────────────────
CREATE TABLE tasks (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id                uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  entity_type            text CHECK (entity_type IS NULL OR entity_type IN (
    'lead','client','project','quote','contract','invoice','vendor',
    'purchase_order','goods_received_note','supplier_invoice','payment_run',
    'document','comms_message','variation','project_milestone'
  )),
  entity_id              uuid,
  title                  text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description            text CHECK (description IS NULL OR length(description) <= 5000),
  assignee_user_id       uuid,
  created_by_user_id     uuid NOT NULL,
  due_date               date,
  priority               text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
  status                 text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed','cancelled')),
  completed_at           timestamptz,
  completed_by_user_id   uuid,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  -- entity_type and entity_id must BOTH be null (standalone task) or
  -- BOTH non-null (task attached to something).
  CONSTRAINT tasks_entity_pairing CHECK (
    (entity_type IS NULL AND entity_id IS NULL)
    OR (entity_type IS NOT NULL AND entity_id IS NOT NULL)
  ),
  -- completed_at only when status='completed'; completed_by_user_id tracks who.
  CONSTRAINT tasks_completion_invariant CHECK (
    (status = 'completed' AND completed_at IS NOT NULL)
    OR (status <> 'completed' AND completed_at IS NULL)
  )
);
ALTER TABLE tasks ADD CONSTRAINT tasks_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE tasks ADD CONSTRAINT tasks_assignee_firm_fkey
  FOREIGN KEY (assignee_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;
ALTER TABLE tasks ADD CONSTRAINT tasks_creator_firm_fkey
  FOREIGN KEY (created_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE RESTRICT;
ALTER TABLE tasks ADD CONSTRAINT tasks_completer_firm_fkey
  FOREIGN KEY (completed_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

-- my-tasks inbox: WHERE firm_id=F AND assignee=U AND status IN (...)
-- ORDER BY due_date ASC NULLS LAST. This matches the inbox query exactly.
CREATE INDEX tasks_inbox_idx      ON tasks(firm_id, assignee_user_id, status, due_date NULLS LAST)
  WHERE assignee_user_id IS NOT NULL;
CREATE INDEX tasks_entity_idx     ON tasks(firm_id, entity_type, entity_id, status)
  WHERE entity_type IS NOT NULL;
-- Overdue: status IN ('pending','in_progress') AND due_date < today.
CREATE INDEX tasks_overdue_idx    ON tasks(firm_id, status, due_date)
  WHERE status IN ('pending','in_progress') AND due_date IS NOT NULL;

ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY tasks_select ON tasks FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY tasks_insert ON tasks FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY tasks_update ON tasks FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY tasks_delete ON tasks FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON tasks TO id_ops_app;

-- ─── tags ─────────────────────────────────────────────────────────────────
CREATE TABLE tags (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id            uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  name               text NOT NULL CHECK (length(name) BETWEEN 1 AND 50),
  color              text NOT NULL DEFAULT 'emerald' CHECK (color IN ('emerald','gold','red','amber','blue','purple','gray','pink')),
  description        text CHECK (description IS NULL OR length(description) <= 500),
  created_by_user_id uuid NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tags ADD CONSTRAINT tags_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE tags ADD CONSTRAINT tags_creator_firm_fkey
  FOREIGN KEY (created_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE RESTRICT;
-- Case-insensitive uniqueness per firm: "VIP" and "vip" are the same tag.
CREATE UNIQUE INDEX tags_firm_lower_name_idx ON tags(firm_id, lower(name));

ALTER TABLE tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE tags FORCE ROW LEVEL SECURITY;
CREATE POLICY tags_select ON tags FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY tags_insert ON tags FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY tags_update ON tags FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY tags_delete ON tags FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON tags TO id_ops_app;

-- ─── entity_tags ──────────────────────────────────────────────────────────
-- Link table. PK is (tag_id, entity_type, entity_id) — a tag can only be
-- applied once to a given entity. firm_id is redundant for integrity but
-- kept for RLS + indexing efficiency.
CREATE TABLE entity_tags (
  firm_id              uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  tag_id               uuid NOT NULL,
  entity_type          text NOT NULL CHECK (entity_type IN (
    'lead','client','project','quote','contract','invoice','vendor',
    'purchase_order','goods_received_note','supplier_invoice','payment_run',
    'document','comms_message','variation'
  )),
  entity_id            uuid NOT NULL,
  tagged_by_user_id    uuid,
  tagged_at            timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tag_id, entity_type, entity_id)
);
ALTER TABLE entity_tags ADD CONSTRAINT entity_tags_tag_firm_fkey
  FOREIGN KEY (tag_id, firm_id) REFERENCES tags(id, firm_id) ON DELETE CASCADE;
ALTER TABLE entity_tags ADD CONSTRAINT entity_tags_user_firm_fkey
  FOREIGN KEY (tagged_by_user_id, firm_id) REFERENCES users(id, firm_id) ON DELETE SET NULL;

CREATE INDEX entity_tags_entity_idx ON entity_tags(firm_id, entity_type, entity_id);
CREATE INDEX entity_tags_tag_idx    ON entity_tags(firm_id, tag_id);

ALTER TABLE entity_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE entity_tags FORCE ROW LEVEL SECURITY;
CREATE POLICY entity_tags_select ON entity_tags FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY entity_tags_insert ON entity_tags FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY entity_tags_delete ON entity_tags FOR DELETE USING (firm_id = current_firm_id());
-- No UPDATE — you untag + retag rather than mutate the link.
GRANT SELECT, INSERT, DELETE ON entity_tags TO id_ops_app;
