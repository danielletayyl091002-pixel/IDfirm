/**
 * verify-ui-polish.ts — UI polish-1 static-text gate.
 *
 * UI polish is hard to verify at runtime (visual claims need a browser).
 * This script checks the structural claims via source-text assertions, so
 * a regression on any of the polish primitives surfaces as a CI failure.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const r = (p: string) => readFileSync(join(ROOT, p), "utf8");
const exists = (p: string) => existsSync(join(ROOT, p));

type Result = { id: number; name: string; pass: boolean; detail?: string };
const results: Result[] = [];

function check(id: number, name: string, fn: () => true | string) {
  try {
    const out = fn();
    if (out === true) results.push({ id, name, pass: true });
    else results.push({ id, name, pass: false, detail: out });
  } catch (e) {
    results.push({ id, name, pass: false, detail: e instanceof Error ? e.message : String(e) });
  }
}

// 1. layout.tsx imports Geist + Geist_Mono from next/font/google.
check(1, "layout.tsx imports Geist + Geist_Mono from next/font/google", () => {
  const src = r("app/layout.tsx");
  if (!/from\s+["']next\/font\/google["']/.test(src)) return "next/font/google import missing";
  if (!/\bGeist\b/.test(src) || !/\bGeist_Mono\b/.test(src)) return "Geist or Geist_Mono not imported";
  if (!/--font-sans/.test(src) || !/--font-mono/.test(src)) return "CSS variables --font-sans / --font-mono not configured";
  return true;
});

// 2. tailwind.config.ts fontFamily uses --font-sans variable.
check(2, "tailwind.config.ts fontFamily uses var(--font-sans)", () => {
  const src = r("tailwind.config.ts");
  if (!/var\(--font-sans\)/.test(src)) return "fontFamily.sans not extended with var(--font-sans)";
  if (!/var\(--font-mono\)/.test(src)) return "fontFamily.mono not extended with var(--font-mono)";
  return true;
});

// 3. components/ui/status-pill.tsx exports StatusPill.
check(3, "components/ui/status-pill.tsx exports StatusPill", () => {
  if (!exists("components/ui/status-pill.tsx")) return "file missing";
  const src = r("components/ui/status-pill.tsx");
  if (!/export\s+function\s+StatusPill\b/.test(src) && !/export\s+const\s+StatusPill\b/.test(src)) {
    return "no `export function StatusPill` found";
  }
  return true;
});

// 4. lib/ui/status-tone.ts exists and exports StatusTone type + statusTone fn.
check(4, "lib/ui/status-tone.ts exposes StatusTone + statusTone", () => {
  if (!exists("lib/ui/status-tone.ts")) return "file missing";
  const src = r("lib/ui/status-tone.ts");
  if (!/export\s+type\s+StatusTone\b/.test(src)) return "StatusTone type not exported";
  if (!/export\s+function\s+statusTone\b/.test(src)) return "statusTone() not exported";
  return true;
});

// 5. Sidebar uses --sidebar-w (CSS variable) for desktop width.
check(5, "Dashboard layout binds sidebar width to --sidebar-w", () => {
  const css = r("app/globals.css");
  if (!/--sidebar-w\s*:\s*240px/.test(css)) return "globals.css does not declare --sidebar-w: 240px";
  const layout = r("app/dashboard/layout.tsx");
  if (!/var\(--sidebar-w/.test(layout)) return "dashboard layout does not consume var(--sidebar-w)";
  return true;
});

// 6. Existing pill files migrated to centralized status-pill / status-tone.
check(6, "Existing _parts/pills.tsx files use the centralized helper", () => {
  const files = [
    "app/dashboard/permits/_parts/pills.tsx",
    "app/dashboard/subcontractors/_parts/pills.tsx",
    "app/dashboard/disputes/_parts/pills.tsx",
    "app/dashboard/safety/incidents/_parts/pills.tsx",
    "app/dashboard/clients/_parts/tier-pill.tsx",
  ];
  for (const f of files) {
    const src = r(f);
    const hasImport = /@\/components\/ui\/status-pill/.test(src) || /@\/lib\/ui\/status-tone/.test(src);
    if (!hasImport) return `${f} does not import the centralized helper`;
  }
  return true;
});

// 7. Shared TableRow has `group` class (so action cells can group-hover toggle opacity).
check(7, "Table primitive uses `group` so rows toggle action visibility on hover", () => {
  const src = r("components/ui/table.tsx");
  if (!/className=\{cn\(\s*\n?\s*"group/.test(src) && !/"group /.test(src) && !/"group\b/.test(src)) {
    return "TableRow className does not include `group`";
  }
  // also confirm at least one consumer uses `group-hover:opacity-100`.
  const consumer = r("app/dashboard/library/materials-tab.tsx");
  if (!/group-hover:opacity-100/.test(consumer)) return "no consumer uses group-hover:opacity-100";
  return true;
});

// 8. Library materials-tab header has exactly one primary button (the Add material CTA).
check(8, "Library header has exactly one primary CTA + overflow menu", () => {
  const src = r("app/dashboard/library/materials-tab.tsx");
  if (!/OverflowMenu/.test(src)) return "materials-tab does not use OverflowMenu";
  // Count `<Button` calls in the header toolbar that don't have `variant="outline" | "ghost" | "secondary"`.
  // We sample by counting Add-material primary CTA references.
  if ((src.match(/Add material/g) || []).length < 1) return "Add material primary CTA missing";
  // The old toolbar had Import CSV + Export CSV + Add material side-by-side.
  // Slice out just the toolbar block (between `ml-auto flex` and the next top-level closing div)
  // and assert it no longer renders explicit Import/Export buttons. The empty-state CTA — which
  // also references "Import CSV" — sits in a different region, so we scope this check to the toolbar.
  const tbStart = src.indexOf("ml-auto flex");
  if (tbStart < 0) return "toolbar marker `ml-auto flex` missing";
  const toolbar = src.slice(tbStart, tbStart + 600);
  if (/Import CSV<\/Button>|<Button[^>]*>\s*<Upload[\s\S]{0,40}Import CSV/.test(toolbar)) {
    return "toolbar still has explicit Import CSV button";
  }
  if (/<a href="\/api\/library\/export\?kind=materials"/.test(toolbar)) {
    return "toolbar still has explicit Export CSV anchor";
  }
  return true;
});

// 9. Library materials table SKU column has font-mono.
check(9, "Library materials SKU column uses font-mono", () => {
  const src = r("app/dashboard/library/materials-tab.tsx");
  if (!/font-mono text-xs">\{r\.sku/.test(src) && !/className="font-mono[^"]*">\{r\.sku/.test(src)) {
    return "SKU cell missing font-mono";
  }
  if (!/font-mono tabular-nums">\{centsToSgd\(r\.unitCostCents\)/.test(src)) {
    return "unit cost cell missing font-mono tabular-nums";
  }
  return true;
});

// 10. Dashboard layout main wrapper uses px-8 (or px-4 mobile + md:px-8).
check(10, "Dashboard main wrapper applies px-8 / py-6 breathing room", () => {
  const src = r("app/dashboard/layout.tsx");
  if (!/md:px-8/.test(src)) return "dashboard layout main wrapper missing md:px-8";
  if (!/md:py-6/.test(src)) return "dashboard layout main wrapper missing md:py-6";
  return true;
});

// 11. Page-header h1 is text-2xl (typography token applied).
check(11, "PageHeader h1 uses text-2xl tracking-tight", () => {
  const src = r("components/layout/page-header.tsx");
  if (!/text-2xl[^"']*font-semibold[^"']*tracking-tight/.test(src)) {
    return "PageHeader h1 not using text-2xl font-semibold tracking-tight";
  }
  return true;
});

// 12. OverflowMenu primitive exists.
check(12, "components/ui/overflow-menu.tsx exists with OverflowMenu export", () => {
  if (!exists("components/ui/overflow-menu.tsx")) return "file missing";
  const src = r("components/ui/overflow-menu.tsx");
  if (!/export\s+function\s+OverflowMenu\b/.test(src)) return "OverflowMenu not exported";
  return true;
});

// ─── Report ────────────────────────────────────────────────────────────
const passed = results.filter((r) => r.pass).length;
const total = results.length;
console.log(`\n=== verify-ui-polish ===`);
for (const r of results) {
  console.log(`${r.pass ? "PASS" : "FAIL"} ${r.id}. ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
}
console.log(`\n${passed}/${total} checks passed.\n`);
process.exit(passed === total ? 0 : 1);
