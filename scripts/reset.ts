/**
 * Dev-only: drop all data + drop + re-run every migration, then re-seed.
 *
 * Strategy: drop schema public cascade (blows away tables, types, policies,
 * indexes, functions), recreate it, then run migrate + seed. This is the
 * only idempotent way to handle a schema that has enums + extensions +
 * RLS + custom roles — TRUNCATE alone leaves enums and migration history
 * inconsistent.
 *
 * Safety: refuses to run when NODE_ENV === 'production'.
 */

import "dotenv/config";
import { spawnSync } from "node:child_process";
import postgres from "postgres";
import { pathToFileURL } from "node:url";

async function main() {
  if (process.env.NODE_ENV === "production") {
    console.error("Refusing to reset in production.");
    process.exit(1);
  }
  const url = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL required.");
    process.exit(1);
  }

  const sql = postgres(url, { max: 1, prepare: false });
  try {
    console.log("DROP SCHEMA public CASCADE...");
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;
      GRANT ALL ON SCHEMA public TO CURRENT_USER;
      GRANT ALL ON SCHEMA public TO public;
    `);
    // id_ops_app is role-level, survives schema drop. Drop it too so 0003
    // can recreate it cleanly — if it doesn't exist, skip silently.
    await sql.unsafe(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'id_ops_app') THEN
          REVOKE ALL ON SCHEMA public FROM id_ops_app;
          DROP OWNED BY id_ops_app CASCADE;
          DROP ROLE id_ops_app;
        END IF;
      END $$;
    `);
    // _migrations lives in public and was dropped above — re-created by migrate.
  } finally {
    await sql.end({ timeout: 5 });
  }

  const run = (args: string[]) => {
    const res = spawnSync("pnpm", args, { stdio: "inherit", shell: process.platform === "win32" });
    if (res.status !== 0) {
      console.error(`\nstep failed: pnpm ${args.join(" ")}`);
      process.exit(res.status ?? 1);
    }
  };

  console.log("\nRe-running migrations...");
  run(["-s", "db:migrate"]);
  console.log("\nRe-running seed...");
  run(["-s", "db:seed"]);
  console.log("\nReset complete.");
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entry && import.meta.url === entry) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
