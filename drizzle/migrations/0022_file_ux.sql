-- 0022_file_ux.sql
-- Slice 3F-A — File UX foundation.
--
-- Two new firm-scoped tables (FORCE RLS, composite FKs PG15+ syntax):
--   document_folders   — hierarchical project folder tree.
--   document_versions  — append-only version history per document.
--
-- Plus extensions to documents (folder_id, current_version_id, thumbnail,
-- display_name, original_*, upload_session_id) and firms (max_file_size_mb,
-- allowed_file_types).
--
-- Backfill in same migration:
--   - One document_versions row per existing document (version 1, is_current).
--   - documents.current_version_id wired via UPDATE.
--   - 7 system-default folders per existing project.

BEGIN;

-- ─── document_folders ─────────────────────────────────────────────────
CREATE TABLE document_folders (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id             uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  project_id          uuid,
  parent_folder_id    uuid,
  name                text NOT NULL,
  description         text,
  sort_order          integer NOT NULL DEFAULT 0,
  system_default      boolean NOT NULL DEFAULT false,
  created_by_user_id  uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_folders_no_self_parent CHECK (parent_folder_id IS NULL OR parent_folder_id <> id)
);

ALTER TABLE document_folders ADD CONSTRAINT document_folders_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE document_folders ADD CONSTRAINT document_folders_project_firm_fkey
  FOREIGN KEY (project_id, firm_id) REFERENCES projects(id, firm_id) ON DELETE CASCADE;
ALTER TABLE document_folders ADD CONSTRAINT document_folders_parent_firm_fkey
  FOREIGN KEY (parent_folder_id, firm_id) REFERENCES document_folders(id, firm_id) ON DELETE CASCADE;
ALTER TABLE document_folders ADD CONSTRAINT document_folders_creator_firm_fkey
  FOREIGN KEY (created_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (created_by_user_id);

-- Case-insensitive uniqueness within (firm, project, parent).
-- COALESCE so NULL project_id and NULL parent_folder_id participate in
-- uniqueness (PG treats NULL as distinct in UNIQUE indexes by default).
CREATE UNIQUE INDEX document_folders_name_uniq ON document_folders (
  firm_id,
  COALESCE(project_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(parent_folder_id, '00000000-0000-0000-0000-000000000000'::uuid),
  lower(name)
);

CREATE INDEX document_folders_tree_idx
  ON document_folders(firm_id, project_id, parent_folder_id, sort_order);

ALTER TABLE document_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_folders FORCE ROW LEVEL SECURITY;
CREATE POLICY document_folders_select ON document_folders FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY document_folders_insert ON document_folders FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY document_folders_update ON document_folders FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY document_folders_delete ON document_folders FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON document_folders TO id_ops_app;

-- ─── document_versions ────────────────────────────────────────────────
CREATE TABLE document_versions (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id               uuid NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  document_id           uuid NOT NULL,
  version_number        integer NOT NULL,
  file_url              text NOT NULL,
  thumbnail_url         text,
  mime_type             text,
  file_size_bytes       bigint,
  uploaded_by_user_id   uuid,
  uploaded_at           timestamptz NOT NULL DEFAULT now(),
  replacement_reason    text,
  is_current            boolean NOT NULL DEFAULT true
);

ALTER TABLE document_versions ADD CONSTRAINT document_versions_id_firm_key UNIQUE (id, firm_id);
ALTER TABLE document_versions ADD CONSTRAINT document_versions_document_firm_fkey
  FOREIGN KEY (document_id, firm_id) REFERENCES documents(id, firm_id) ON DELETE CASCADE;
ALTER TABLE document_versions ADD CONSTRAINT document_versions_uploader_firm_fkey
  FOREIGN KEY (uploaded_by_user_id, firm_id) REFERENCES users(id, firm_id)
  ON DELETE SET NULL (uploaded_by_user_id);

CREATE UNIQUE INDEX document_versions_doc_num_uniq
  ON document_versions(firm_id, document_id, version_number);
CREATE INDEX document_versions_current_idx
  ON document_versions(firm_id, document_id, is_current) WHERE is_current = true;

ALTER TABLE document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY document_versions_select ON document_versions FOR SELECT USING (firm_id = current_firm_id());
CREATE POLICY document_versions_insert ON document_versions FOR INSERT WITH CHECK (firm_id = current_firm_id());
CREATE POLICY document_versions_update ON document_versions FOR UPDATE USING (firm_id = current_firm_id()) WITH CHECK (firm_id = current_firm_id());
CREATE POLICY document_versions_delete ON document_versions FOR DELETE USING (firm_id = current_firm_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON document_versions TO id_ops_app;

-- ─── documents extensions ─────────────────────────────────────────────
ALTER TABLE documents ADD COLUMN folder_id                 uuid;
ALTER TABLE documents ADD COLUMN current_version_id        uuid;
ALTER TABLE documents ADD COLUMN original_file_size_bytes  bigint;
ALTER TABLE documents ADD COLUMN original_mime_type        text;
ALTER TABLE documents ADD COLUMN thumbnail_url             text;
ALTER TABLE documents ADD COLUMN upload_session_id         uuid;
ALTER TABLE documents ADD COLUMN display_name              text;

ALTER TABLE documents ADD CONSTRAINT documents_folder_firm_fkey
  FOREIGN KEY (folder_id, firm_id) REFERENCES document_folders(id, firm_id)
  ON DELETE SET NULL (folder_id);
ALTER TABLE documents ADD CONSTRAINT documents_current_version_firm_fkey
  FOREIGN KEY (current_version_id, firm_id) REFERENCES document_versions(id, firm_id)
  ON DELETE SET NULL (current_version_id);

CREATE INDEX documents_folder_idx ON documents(firm_id, folder_id);
CREATE INDEX documents_upload_session_idx
  ON documents(firm_id, upload_session_id) WHERE upload_session_id IS NOT NULL;

-- ─── firms extensions ─────────────────────────────────────────────────
ALTER TABLE firms ADD COLUMN max_file_size_mb integer NOT NULL DEFAULT 25;
ALTER TABLE firms ADD COLUMN allowed_file_types text[] NOT NULL
  DEFAULT ARRAY['pdf','jpg','jpeg','png','webp','gif','docx','xlsx','csv','txt','dwg','dxf']::text[];

-- ─── backfill: one document_versions row per existing document ────────
WITH inserted AS (
  INSERT INTO document_versions (
    firm_id, document_id, version_number, file_url, mime_type,
    file_size_bytes, uploaded_at, is_current
  )
  SELECT
    d.firm_id,
    d.id,
    1,
    d.storage_path,
    d.mime_type,
    COALESCE(d.size_bytes::bigint, 0),
    d.received_at,
    true
  FROM documents d
  WHERE NOT EXISTS (
    SELECT 1 FROM document_versions v WHERE v.document_id = d.id
  )
  RETURNING id, document_id, mime_type, file_size_bytes
)
UPDATE documents d
   SET current_version_id       = i.id,
       original_mime_type       = COALESCE(d.original_mime_type, i.mime_type),
       original_file_size_bytes = COALESCE(d.original_file_size_bytes, i.file_size_bytes)
  FROM inserted i
 WHERE d.id = i.document_id;

-- ─── backfill: 7 system default folders per existing project ──────────
INSERT INTO document_folders (firm_id, project_id, parent_folder_id, name, system_default, sort_order)
SELECT p.firm_id, p.id, NULL, d.folder_name, true, d.folder_sort
  FROM projects p
  CROSS JOIN (VALUES
    ('Brief', 1),
    ('Design', 2),
    ('Permits', 3),
    ('Quotes', 4),
    ('Progress Photos', 5),
    ('Handover', 6),
    ('Other', 7)
  ) AS d(folder_name, folder_sort)
 WHERE NOT EXISTS (
   SELECT 1 FROM document_folders f
    WHERE f.firm_id = p.firm_id
      AND f.project_id = p.id
      AND f.parent_folder_id IS NULL
      AND lower(f.name) = lower(d.folder_name)
 );

COMMIT;
