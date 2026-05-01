import "dotenv/config";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import postgres from "postgres";

type CheckResult =
  | { id: number; name: string; status: "pass" | "fail" | "deferred"; detail?: string };

const results: CheckResult[] = [];
const ROOT = process.cwd();

function read(p: string): string { return readFileSync(join(ROOT, p), "utf8"); }
function exists(p: string): boolean { try { statSync(join(ROOT, p)); return true; } catch { return false; } }

// -----------------------------------------------------------------------------
// Check 1: RLS policies exist and are tested.
// - Policy count on every firm-scoped table must be >= 4 (S/I/U/D).
// - RLS + FORCE must be enabled on every firm-scoped table.
// - RLS test file must exist.
// -----------------------------------------------------------------------------
async function check1_rls() {
  if (!process.env.DATABASE_URL) {
    results.push({
      id: 1, name: "RLS policies exist and are tested",
      status: "fail", detail: "DATABASE_URL not set; cannot verify live policies.",
    });
    return;
  }
  const client = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
  try {
    const firmScoped = [
      "firms","users","clients","leads","projects","material_items","labor_rates",
      "quotes","quote_line_items","contracts","invoices","client_portal_events",
      "memory_chunks","agent_runs",
      "vendors","purchase_orders","po_line_items","goods_received_notes","grn_line_items",
      "supplier_invoices","supplier_invoice_line_items","payment_runs","payment_run_items",
      "ingestion_sources","documents","events","integrations","sync_runs",
      "metrics_snapshots","report_runs","report_definitions",
      "subcontractors","subcontractor_workers","subcontractor_rate_cards",
      "subcontractor_project_assignments","subcontractor_availability",
      "subcontractor_compliance_docs","subcontractor_ratings","subcontractor_metrics",
      "casetrust_disputes","deposit_protections","deposit_release_milestones",
      "workplace_incidents",
      "project_financial_metrics","cashflow_forecasts","vendor_concentration",
      "subcontractor_concentration","ar_aging_per_client",
      "document_folders","document_versions",
      "client_touchpoints","dlp_records","defects","defect_attachments",
      "maintenance_contracts","maintenance_visits","upsell_opportunities","referral_credits",
    ];

    const missing: string[] = [];
    for (const t of firmScoped) {
      const [meta] = await client<{ relrowsecurity: boolean; relforcerowsecurity: boolean }[]>`
        SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = ${t}
      `;
      if (!meta || !meta.relrowsecurity || !meta.relforcerowsecurity) {
        missing.push(`${t}(rls=${meta?.relrowsecurity},force=${meta?.relforcerowsecurity})`);
        continue;
      }
      const [policyCount] = await client<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_policies WHERE tablename = ${t}
      `;
      if (!policyCount || policyCount.n < 4) missing.push(`${t}(policies=${policyCount?.n ?? 0})`);
    }

    // Forbid USING (true).
    const lax = await client<{ tablename: string; policyname: string }[]>`
      SELECT tablename, policyname FROM pg_policies
      WHERE qual = 'true' OR with_check = 'true'
    `;

    const testFile = exists("tests/rls/isolation.test.ts");
    if (missing.length > 0 || lax.length > 0 || !testFile) {
      results.push({
        id: 1, name: "RLS policies exist and are tested",
        status: "fail",
        detail: [
          missing.length ? `missing/insufficient: ${missing.join(", ")}` : "",
          lax.length ? `lax USING(true): ${lax.map((r) => r.tablename + "/" + r.policyname).join(", ")}` : "",
          testFile ? "" : "tests/rls/isolation.test.ts missing",
        ].filter(Boolean).join("; "),
      });
    } else {
      results.push({ id: 1, name: "RLS policies exist and are tested", status: "pass" });
    }
  } finally {
    await client.end();
  }
}

// -----------------------------------------------------------------------------
// Check 2: every money column is integer (cents).
//   - Schema file has no numeric/decimal/real/double precision/float types.
//   - Every money-ish column name ends in _cents.
//   - Live DB: no non-integer numeric columns on named cents columns.
// -----------------------------------------------------------------------------
async function check2_money() {
  const bannedTypes = /\b(numeric|decimal|real|doublePrecision|double precision|float)\b/i;
  const schema = read("lib/db/schema.ts");
  const sqlFiles = readdirSync(join(ROOT, "drizzle/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .map((f) => ({ name: f, body: read(`drizzle/migrations/${f}`) }));

  // Strip both `//` line comments and `/* ... */` block/JSDoc comments before scanning,
  // so documentation that mentions the banned types doesn't register as a hit.
  const schemaStripped = schema
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const schemaHit = bannedTypes.test(schemaStripped);
  const sqlHits = sqlFiles.flatMap((f) =>
    // allow "real" only inside quoted strings or comments; cheap check: reject any unquoted token.
    [...f.body.matchAll(/\b(numeric|decimal|double precision|real|float4|float8)\b/gi)]
      .filter((m) => {
        // skip matches inside line comments
        const lineStart = f.body.lastIndexOf("\n", m.index!) + 1;
        const line = f.body.slice(lineStart, f.body.indexOf("\n", m.index!));
        return !/^\s*--/.test(line);
      })
      .map((m) => `${f.name}:${m[0]}`),
  );

  if (schemaHit || sqlHits.length > 0) {
    results.push({
      id: 2, name: "Money fields stored as integer cents",
      status: "fail",
      detail: [
        schemaHit ? "banned type found in lib/db/schema.ts" : "",
        sqlHits.length ? `banned types in SQL: ${sqlHits.join(", ")}` : "",
      ].filter(Boolean).join("; "),
    });
    return;
  }

  if (process.env.DATABASE_URL) {
    const client = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
    try {
      const rows = await client<{ table_name: string; column_name: string; data_type: string }[]>`
        SELECT table_name, column_name, data_type
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (column_name LIKE '%_cents' OR column_name LIKE '%amount%')
          AND data_type NOT IN ('integer','bigint')
      `;
      if (rows.length > 0) {
        results.push({
          id: 2, name: "Money fields stored as integer cents",
          status: "fail",
          detail: `DB columns not integer: ${rows.map((r) => `${r.table_name}.${r.column_name}:${r.data_type}`).join(", ")}`,
        });
        return;
      }
    } finally {
      await client.end();
    }
  }

  results.push({ id: 2, name: "Money fields stored as integer cents", status: "pass" });
}

// -----------------------------------------------------------------------------
// Check 3: every agent file < 300 lines and isolated.
// -----------------------------------------------------------------------------
function check3_agents() {
  const dir = join(ROOT, "lib/agents");
  if (!exists("lib/agents")) {
    results.push({
      id: 3, name: "Every agent file < 300 lines and isolated",
      status: "deferred", detail: "No agents exist yet; becomes live in the agent phase.",
    });
    return;
  }
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));
  if (files.length === 0) {
    results.push({
      id: 3, name: "Every agent file < 300 lines and isolated",
      status: "deferred", detail: "lib/agents/ is empty.",
    });
    return;
  }
  const bad: string[] = [];
  // Sibling TOP-LEVEL imports only: `from './foo'` where foo has no slash.
  // Subdir imports like `from './foo/bar'` are allowed (an agent may have
  // private helper files under its own directory).
  const siblingTopLevel = /from\s+["']\.\/([^/"']+)["']/g;
  for (const f of files) {
    const body = read(`lib/agents/${f}`);
    const lines = body.split("\n").length;
    if (lines >= 300) bad.push(`${f}:${lines}L`);
    if (f !== "supervisor.ts") {
      for (const m of body.matchAll(siblingTopLevel)) {
        const name = m[1]!;
        if (name !== "supervisor") {
          bad.push(`${f} imports sibling agent ./${name}`);
        }
      }
    }
  }
  results.push(
    bad.length
      ? { id: 3, name: "Every agent file < 300 lines and isolated", status: "fail", detail: bad.join("; ") }
      : { id: 3, name: "Every agent file < 300 lines and isolated", status: "pass" },
  );
}

// -----------------------------------------------------------------------------
// Check 4: Zod validates every agent I/O boundary.
// -----------------------------------------------------------------------------
function check4_zod() {
  const dir = "lib/agents";
  if (!exists(dir)) {
    results.push({
      id: 4, name: "Zod validates every agent I/O boundary",
      status: "deferred", detail: "No agents exist yet; becomes live in the agent phase.",
    });
    return;
  }
  const files = readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(".ts"));
  if (files.length === 0) {
    results.push({
      id: 4, name: "Zod validates every agent I/O boundary",
      status: "deferred", detail: "lib/agents/ is empty.",
    });
    return;
  }
  const bad: string[] = [];
  for (const f of files) {
    if (f === "supervisor.ts") continue;
    const body = read(`${dir}/${f}`);
    const hasZodImport = /from\s+["']zod["']/.test(body);
    const hasParse = /\.parse\s*\(|\.safeParse\s*\(/.test(body);
    const hasSchema = /Schema\s*=\s*z\./.test(body);
    if (!hasZodImport || !hasParse || !hasSchema) {
      bad.push(`${f} (zodImport=${hasZodImport}, parse=${hasParse}, schema=${hasSchema})`);
    }
  }
  results.push(
    bad.length
      ? { id: 4, name: "Zod validates every agent I/O boundary", status: "fail", detail: bad.join("; ") }
      : { id: 4, name: "Zod validates every agent I/O boundary", status: "pass" },
  );
}

// -----------------------------------------------------------------------------
// Check 5: no raw SQL outside drizzle/migrations and scripts/migrate.ts.
// Runs ESLint.
// -----------------------------------------------------------------------------
function check5_rawSql() {
  const res = spawnSync("pnpm", ["-s", "exec", "eslint", ".", "--max-warnings=0"], {
    cwd: ROOT, stdio: "pipe", encoding: "utf8", shell: process.platform === "win32",
  });
  if (res.status === 0) {
    results.push({ id: 5, name: "No raw SQL outside /drizzle/migrations", status: "pass" });
  } else {
    results.push({
      id: 5, name: "No raw SQL outside /drizzle/migrations",
      status: "fail",
      detail: (res.stdout + res.stderr).slice(0, 1500),
    });
  }
}

// -----------------------------------------------------------------------------
// Check 6: seed script runs cleanly.
// -----------------------------------------------------------------------------
function check6_seed() {
  const res = spawnSync("pnpm", ["-s", "db:seed"], {
    cwd: ROOT, stdio: "pipe", encoding: "utf8", shell: process.platform === "win32",
  });
  if (res.status === 0) {
    results.push({ id: 6, name: "Seed script runs cleanly", status: "pass" });
  } else {
    results.push({
      id: 6, name: "Seed script runs cleanly",
      status: "fail", detail: (res.stdout + res.stderr).slice(0, 1500),
    });
  }
}

// -----------------------------------------------------------------------------
// Check 7: multi-firm RLS isolation test passes.
// -----------------------------------------------------------------------------
function check7_rlsTest() {
  const res = spawnSync("pnpm", ["-s", "test:rls"], {
    cwd: ROOT, stdio: "pipe", encoding: "utf8", shell: process.platform === "win32",
  });
  if (res.status === 0) {
    results.push({ id: 7, name: "Multi-firm RLS isolation test passes", status: "pass" });
  } else {
    results.push({
      id: 7, name: "Multi-firm RLS isolation test passes",
      status: "fail", detail: (res.stdout + res.stderr).slice(0, 1500),
    });
  }
}

// -----------------------------------------------------------------------------
// Check 10: app/**/page.tsx files only export Next.js page conventions.
// Non-page named exports (StatusPill, RoleBadge, etc.) silently break the
// typedRoutes registry and produce confusing "not an existing route" errors
// at build time. Move co-located helpers to a `_parts/` sibling file.
//
// Allowed named exports on a page.tsx: dynamic, dynamicParams, revalidate,
// fetchCache, runtime, preferredRegion, generateStaticParams, generateMetadata,
// metadata, viewport, generateViewport, experimental_ppr, config.
// -----------------------------------------------------------------------------
const ALLOWED_PAGE_EXPORTS = new Set([
  "dynamic", "dynamicParams", "revalidate", "fetchCache", "runtime",
  "preferredRegion", "generateStaticParams", "generateMetadata", "metadata",
  "viewport", "generateViewport", "experimental_ppr", "config",
]);

function check10_pageExports() {
  function walk(dir: string, out: string[] = []): string[] {
    for (const e of readdirSync(join(ROOT, dir))) {
      const full = join(dir, e);
      const st = statSync(join(ROOT, full));
      if (st.isDirectory()) walk(full, out);
      else if (e === "page.tsx") out.push(full);
    }
    return out;
  }
  const offenders: string[] = [];
  for (const f of walk("app")) {
    const src = read(f);
    // Match `export <const|function|class|let|var|async function> NAME` (not `default`).
    // `export type X` and `export interface X` are erased at runtime — allowed.
    const re = /^export\s+(?:async\s+)?(?:const|function|class|let|var)\s+([A-Za-z_$][\w$]*)/gm;
    for (const m of src.matchAll(re)) {
      const name = m[1]!;
      if (name === "default") continue;
      if (ALLOWED_PAGE_EXPORTS.has(name)) continue;
      offenders.push(`${f} → ${name}`);
    }
  }
  if (offenders.length === 0) {
    results.push({ id: 10, name: "page.tsx files only export Next.js page conventions", status: "pass" });
  } else {
    results.push({
      id: 10, name: "page.tsx files only export Next.js page conventions",
      status: "fail",
      detail:
        "Non-page named exports break typedRoutes route registration. Move helpers to a `_parts/` sibling file.\n  " +
        offenders.join("\n  "),
    });
  }
}

// -----------------------------------------------------------------------------
// Check 11: dashboard pages render with compiled CSS.
// Class-name-in-source verify scripts pass even when the CSS bundle fails
// to compile or the HTML never references it. This check probes the live
// dev server and confirms a real CSS bundle is served. SKIPS when no dev
// server is reachable — does not block CI when the server is down. Set
// REQUIRE_RENDER=1 to hard-fail in environments that boot a server first.
// -----------------------------------------------------------------------------
async function check11_render() {
  const port = process.env.PORT ?? "3000";
  const probeUrl = `http://localhost:${port}/login`;
  let html: string;
  try {
    const res = await fetch(probeUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      const detail = `dev server at ${probeUrl} returned ${res.status}`;
      results.push({
        id: 11, name: "Dashboard pages render with compiled CSS",
        status: process.env.REQUIRE_RENDER === "1" ? "fail" : "deferred",
        detail: process.env.REQUIRE_RENDER === "1" ? detail : `${detail} — skipped (set REQUIRE_RENDER=1 to enforce)`,
      });
      return;
    }
    html = await res.text();
  } catch (e) {
    const detail = `no dev server reachable at ${probeUrl} (${e instanceof Error ? e.message : String(e)})`;
    results.push({
      id: 11, name: "Dashboard pages render with compiled CSS",
      status: process.env.REQUIRE_RENDER === "1" ? "fail" : "deferred",
      detail: process.env.REQUIRE_RENDER === "1" ? detail : `${detail} — skipped (set REQUIRE_RENDER=1 to enforce)`,
    });
    return;
  }
  // Extract first CSS link, fetch it, validate it has compiled Tailwind.
  const cssMatch = html.match(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+\.css[^"']*)["']/);
  if (!cssMatch) {
    results.push({
      id: 11, name: "Dashboard pages render with compiled CSS",
      status: "fail",
      detail: `${probeUrl} HTML has no <link rel=stylesheet> — Tailwind/PostCSS pipeline is not emitting CSS`,
    });
    return;
  }
  const cssUrl = cssMatch[1]!.startsWith("http") ? cssMatch[1]! : `http://localhost:${port}${cssMatch[1]}`;
  try {
    const cssRes = await fetch(cssUrl, { signal: AbortSignal.timeout(5000) });
    if (!cssRes.ok) {
      results.push({
        id: 11, name: "Dashboard pages render with compiled CSS",
        status: "fail", detail: `CSS bundle ${cssUrl} returned ${cssRes.status}`,
      });
      return;
    }
    const css = await cssRes.text();
    if (css.length < 10_000 || !/--primary|hsl\(var\(--primary/.test(css) || !/\{[^{}]*[a-z-]+\s*:[^{}]+\}/.test(css)) {
      results.push({
        id: 11, name: "Dashboard pages render with compiled CSS",
        status: "fail",
        detail: `CSS bundle suspiciously small or empty (size=${css.length}; primary token present=${/--primary/.test(css)}; rule bodies=${/\{[^{}]*:[^{}]+\}/.test(css)})`,
      });
      return;
    }
    // Confirm Geist next/font integration didn't break.
    const htmlTag = html.match(/<html[^>]*>/i)?.[0] ?? "";
    const geistVars = (htmlTag.match(/__variable_/g) ?? []).length;
    if (geistVars < 2) {
      results.push({
        id: 11, name: "Dashboard pages render with compiled CSS",
        status: "fail",
        detail: `<html> has ${geistVars} font CSS-variable classes (expect ≥2 for Geist Sans + Mono) — next/font integration may be broken`,
      });
      return;
    }
    results.push({ id: 11, name: "Dashboard pages render with compiled CSS", status: "pass" });
  } catch (e) {
    results.push({
      id: 11, name: "Dashboard pages render with compiled CSS",
      status: "fail", detail: `CSS fetch threw: ${e instanceof Error ? e.message : String(e)}`,
    });
  }
}

/**
 * Standing deferrals — surfaced on every audit run so no-one forgets.
 * These are NOT gate failures; they're known gaps with explicit later-phase plans.
 */
const STANDING_DEFERRALS: CheckResult[] = [
  {
    id: 100,
    name: "report_definitions global-template read (Case C-i)",
    status: "deferred",
    detail:
      "Firm A reading a report_definitions row with firm_id IS NULL is not asserted. Requires a BYPASSRLS admin role to seed the global. Promote to Phase 3.",
  },
  {
    id: 8,
    name: "Every agent stub tested for graceful missing_api_key",
    status: "deferred",
    detail:
      "Phase 3 will gate. Scaffolding: every non-supervisor lib/agents/*.ts must have a vitest test asserting the stub returns {ok:false, code:'missing_api_key'} when ANTHROPIC_API_KEY is unset.",
  },
  {
    id: 9,
    name: "Every firm-scoped route uses withFirm",
    status: "deferred",
    detail:
      "Phase 3 will gate via a static scan of app/dashboard + app/api route handlers that SELECT/INSERT/UPDATE/DELETE without a withFirm wrapper. Intentional exceptions: getQuoteByToken (portal read), listDevUsers (dev-only), report_runs logging via withFirm already.",
  },
];

function report() {
  console.log("\n=== Phase 1 Audit ===");
  for (const r of [...results, ...STANDING_DEFERRALS]) {
    const sym = r.status === "pass" ? "PASS" : r.status === "deferred" ? "DEFERRED" : "FAIL";
    console.log(`[${sym}] ${r.id}. ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
  }
  const failed = results.filter((r) => r.status === "fail");
  console.log(
    failed.length === 0
      ? "\nAll non-deferred checks passed.\n"
      : `\n${failed.length} check(s) failed.\n`,
  );
  // Setting exitCode + letting the event loop drain avoids a libuv
  // assertion on Windows when AbortSignal.timeout timers from check 11
  // are still mid-cleanup at hard-exit time.
  process.exitCode = failed.length === 0 ? 0 : 1;
}

(async () => {
  await check1_rls();
  await check2_money();
  check3_agents();
  check4_zod();
  check5_rawSql();
  check6_seed();
  check7_rlsTest();
  check10_pageExports();
  await check11_render();
  report();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
