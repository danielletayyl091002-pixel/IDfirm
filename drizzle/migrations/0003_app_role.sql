-- 0003_app_role.sql
--
-- Neon's default login role (neondb_owner) has BYPASSRLS, which overrides
-- FORCE ROW LEVEL SECURITY. Fix: create a second role `id_ops_app` WITHOUT
-- BYPASSRLS and grant it CRUD on every table. The app and the RLS test
-- `SET LOCAL ROLE id_ops_app` at the start of every transaction, so all
-- data access goes through a role where RLS is actually enforced.
--
-- Migrations and seed keep running as neondb_owner (which can cross-firm
-- insert during seeding because BYPASSRLS — acceptable, seed is trusted
-- and sets app.firm_id per firm-batch anyway for demonstration).
--
-- Phase 2 note: when swapping to Supabase Auth, the equivalent is the
-- `authenticated` role, which is also NOBYPASSRLS by default. The
-- mechanism (SET LOCAL ROLE + SET LOCAL app.firm_id, or its auth.jwt()
-- equivalent) is unchanged.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'id_ops_app') THEN
    CREATE ROLE id_ops_app NOLOGIN NOBYPASSRLS NOINHERIT;
  END IF;
END $$;

-- Allow whoever is applying this migration (typically neondb_owner) to
-- `SET ROLE id_ops_app` at session time without a password.
GRANT id_ops_app TO CURRENT_USER;

-- Schema + table + sequence privileges. Default-privileges clauses ensure
-- tables created by future migrations also become accessible to id_ops_app.
GRANT USAGE ON SCHEMA public TO id_ops_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO id_ops_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO id_ops_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO id_ops_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO id_ops_app;

-- Auth helper: the function is SECURITY INVOKER, so it runs as the caller.
-- id_ops_app needs EXECUTE to call it inside policy evaluation.
GRANT EXECUTE ON FUNCTION current_firm_id() TO id_ops_app;
