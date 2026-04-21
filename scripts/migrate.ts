import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

const url = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL (or DATABASE_ADMIN_URL) is required");
  process.exit(1);
}

const client = postgres(url, { max: 1, prepare: false });

async function main() {
  await client`
    CREATE TABLE IF NOT EXISTS _migrations (
      id serial PRIMARY KEY,
      name text UNIQUE NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  const dir = join(process.cwd(), "drizzle", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

  for (const name of files) {
    const [row] = await client`SELECT 1 FROM _migrations WHERE name = ${name}`;
    if (row) {
      console.log(`skip  ${name}`);
      continue;
    }
    const sqlText = readFileSync(join(dir, name), "utf8");
    console.log(`apply ${name}`);
    await client.begin(async (tx) => {
      await tx.unsafe(sqlText);
      await tx`INSERT INTO _migrations (name) VALUES (${name})`;
    });
  }

  console.log("migrations complete");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => client.end());
