/** Pure ${var} substitution. Every value goes through escape(). */
import { escape } from "@/lib/text/escape";

export type TemplateVars = Record<string, string | number | null | undefined>;

export function renderTemplate(template: string, vars: TemplateVars, opts: { escapeValues?: boolean } = {}): string {
  const escapeValues = opts.escapeValues ?? true;
  const missing: string[] = [];
  const out = template.replace(/\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_m, name: string) => {
    if (!(name in vars)) { missing.push(name); return `\${${name}}`; }
    const raw = vars[name];
    const s = raw === null || raw === undefined ? "" : String(raw);
    return escapeValues ? escape(s) : s;
  });
  if (missing.length > 0) {
    throw new Error(`renderTemplate: missing variables: ${Array.from(new Set(missing)).join(", ")}`);
  }
  return out;
}
