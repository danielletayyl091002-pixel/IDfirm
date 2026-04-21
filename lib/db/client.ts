import "dotenv/config";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql as drizzleSql } from "drizzle-orm";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");

const globalForSql = globalThis as unknown as { __sql?: ReturnType<typeof postgres> };
export const sql = globalForSql.__sql ?? postgres(url, { max: 10, prepare: false });
if (process.env.NODE_ENV !== "production") globalForSql.__sql = sql;

export const db = drizzle(sql, { schema });

/** Transaction handle passed to withFirm's callback. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function setLocalFirmIdStatement(firmId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(firmId)) {
    throw new Error(`withFirm: invalid firmId shape: ${firmId}`);
  }
  return drizzleSql.raw(`SELECT set_config('app.firm_id', '${firmId}', true)`);
}

/**
 * Run `fn` inside a transaction with `app.firm_id` set for the lifetime of
 * that transaction. Any query executed outside this wrapper sees
 * current_firm_id() = NULL and therefore zero rows from firm-scoped tables.
 */
export async function withFirm<T>(firmId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    // Drop BYPASSRLS by switching to the app role. Phase 2 (Supabase Auth)
    // uses the `authenticated` role the same way.
    await tx.execute(drizzleSql.raw(`SET LOCAL ROLE id_ops_app`));
    await tx.execute(setLocalFirmIdStatement(firmId));
    return fn(tx);
  }) as Promise<T>;
}
