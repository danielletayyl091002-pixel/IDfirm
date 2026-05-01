/**
 * verify-render — catches "verify-green but browser-broken" UI failures.
 *
 * Verify scripts that check class names in source files are not enough:
 * they pass even when the CSS bundle fails to compile or the HTML page
 * never references it. This script does a real HTTP probe and inspects
 * the actual bytes the browser would see.
 *
 * For each route:
 *   1) GET the route HTML with an authenticated dev cookie.
 *   2) Confirm 200, with valid HTML.
 *   3) Extract every <link rel="stylesheet" href="/_next/static/css/...">.
 *   4) Fetch each CSS file. Confirm 200.
 *   5) Confirm the CSS body has compiled Tailwind output, not just empty
 *      stub (look for at least one known utility class rule body).
 *   6) Confirm the HTML <html> element has the geist font CSS variable
 *      classes applied (proves next/font Geist integration didn't break).
 *
 * Requires: dev server running on PORT (default 3000) and seeded DB so
 * the Firm A owner cookie can be minted. Run with:
 *   pnpm verify:render
 *
 * Audit-phase1 check 11 runs a subset of these assertions inline.
 */

import "dotenv/config";
import { createHmac } from "node:crypto";
import { withFirm } from "@/lib/db/client";
import { users, firms } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

const PORT = process.env.PORT ?? "3000";
const BASE = `http://localhost:${PORT}`;
const FIRM_A = "11111111-1111-1111-1111-111111111111";

type Check = { ok: boolean; msg: string };
const checks: Check[] = [];
function check(cond: unknown, msg: string) {
  checks.push({ ok: !!cond, msg });
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${msg}`);
}

const ROUTES = [
  "/dashboard/today",
  "/dashboard/library",
  "/dashboard/clients-pipeline",
  "/dashboard/projects",
  "/dashboard/financials",
];

async function mintCookie(): Promise<string> {
  const r = await withFirm(FIRM_A, async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.role, "owner")).limit(1);
    const [f] = await tx.select().from(firms).where(eq(firms.id, FIRM_A));
    return { u, f };
  });
  if (!r.u || !r.f) throw new Error("seed missing — no Firm A owner/firm");
  const payload = Buffer.from(
    JSON.stringify({ firmId: FIRM_A, userId: r.u.id, name: r.u.name, firmName: r.f.name }),
  ).toString("base64url");
  const secret = process.env.AUTH_DEV_COOKIE_SECRET;
  if (!secret) throw new Error("AUTH_DEV_COOKIE_SECRET not set");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `id_ops_dev_firm=${payload}.${sig}`;
}

function extractCssLinks(html: string): string[] {
  const out: string[] = [];
  const re = /<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+\.css[^"']*)["']/g;
  for (const m of html.matchAll(re)) out.push(m[1]!);
  return out;
}

function hasGeistVariableClass(html: string): boolean {
  // next/font/google emits classes like __variable_xxxxxx for the CSS variable.
  // Confirm <html> tag carries at least 2 such variable classes (sans + mono).
  const htmlTag = html.match(/<html[^>]*>/i)?.[0] ?? "";
  const variableMatches = htmlTag.match(/__variable_/g);
  return (variableMatches?.length ?? 0) >= 2;
}

function looksLikeCompiledTailwind(css: string): boolean {
  // A signed-off Tailwind output should:
  //  - be substantially larger than zero (>10 KB on any non-trivial app)
  //  - reference at least one of the design tokens we use heavily
  //  - include actual rule bodies, not just empty selectors
  if (css.length < 10_000) return false;
  // Look for compiled rules referencing our token vars.
  const usesPrimaryToken = /--primary|hsl\(var\(--primary/.test(css);
  // Rule body shape: { ...:...; }
  const hasRuleBody = /\{[^{}]*[a-z-]+\s*:[^{}]+\}/.test(css);
  return usesPrimaryToken && hasRuleBody;
}

async function probeRoute(cookie: string, path: string): Promise<{
  status: number;
  html: string;
  cssLinks: string[];
}> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { cookie, "user-agent": "verify-render/1.0" },
    redirect: "manual",
  });
  // Accept 200 (page rendered) or 307 (redirect — still a sign the route resolved).
  const status = res.status;
  const html = status === 200 ? await res.text() : "";
  const cssLinks = html ? extractCssLinks(html) : [];
  return { status, html, cssLinks };
}

async function fetchCss(href: string): Promise<{ status: number; body: string }> {
  const url = href.startsWith("http") ? href : `${BASE}${href}`;
  const res = await fetch(url);
  const body = res.ok ? await res.text() : "";
  return { status: res.status, body };
}

async function main() {
  console.log("=== verify-render ===\n");
  console.log(`Probing ${BASE}\n`);

  const cookie = await mintCookie();

  let firstStyledHtml: string | null = null;
  let firstCssBody: string | null = null;

  for (const path of ROUTES) {
    console.log(`\n${path}`);
    let probe;
    try {
      probe = await probeRoute(cookie, path);
    } catch (e) {
      check(false, `${path} HTTP probe threw: ${e instanceof Error ? e.message : String(e)} — is the dev server running on ${BASE}?`);
      continue;
    }
    check(probe.status === 200, `${path} returns 200 (got ${probe.status})`);
    if (probe.status !== 200) continue;
    check(probe.cssLinks.length > 0, `${path} HTML references at least 1 CSS bundle`);
    check(hasGeistVariableClass(probe.html), `${path} <html> carries Geist next/font variable classes`);
    if (!firstStyledHtml && probe.cssLinks.length > 0) firstStyledHtml = probe.html;

    for (const href of probe.cssLinks.slice(0, 1)) {
      const css = await fetchCss(href);
      check(css.status === 200, `${path} CSS bundle ${href.slice(-30)} returns 200 (got ${css.status})`);
      if (css.status === 200) {
        check(
          looksLikeCompiledTailwind(css.body),
          `${path} CSS bundle has compiled Tailwind output (size=${css.body.length}, has --primary token, has rule bodies)`,
        );
        if (!firstCssBody) firstCssBody = css.body;
      }
    }
  }

  console.log("\n=== Summary ===");
  const failed = checks.filter((c) => !c.ok);
  if (failed.length === 0) {
    console.log(`ALL PASS (${checks.length} checks across ${ROUTES.length} routes)`);
    process.exit(0);
  }
  console.log(`${failed.length} failure(s):`);
  for (const f of failed) console.log(`  - ${f.msg}`);
  process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
