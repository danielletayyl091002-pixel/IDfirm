import { describe, it, expect } from "vitest";
import { renderTemplate } from "@/lib/contract/template";
import { renderContractMarkdown, type ContractVars } from "@/lib/contract/render";
import { escape } from "@/lib/text/escape";

/**
 * XSS-style fuzz payloads. Anything containing raw HTML / JS / template
 * syntax MUST be escaped before appearing in the rendered contract. We
 * assert the escaped form appears AND the raw form does not.
 */
// Pure HTML/JS injection payloads. SQL-shaped payloads are handled by
// parameterized queries, not escape() — they're out of scope here.
const XSS_PAYLOADS = [
  `<script>alert(1)</script>`,
  `"><img src=x onerror=alert(1)>`,
  `<iframe srcdoc="<script>alert(1)</script>">`,
  `"><svg onload=alert(1)>`,
  `<a href="x" onclick="alert(1)">link</a>`,
  `&<>"'`, // all escape-map chars
] as const;

function rawIsEscaped(rendered: string, raw: string): { escapedPresent: boolean; rawUnsafe: boolean } {
  const escaped = escape(raw);
  // Contract of escape(): every `<`, `>`, `&`, `"` in input must become the
  // corresponding entity. The core invariant we assert is that no raw
  // tag-start (`<` followed by a letter or `/` or `!`) survives anywhere in
  // the output. Attribute-name substrings like `onerror=` can legitimately
  // appear inside escaped text (as inert text) — they're only dangerous if
  // a tag is open, which requires an unescaped `<`.
  const startsTag = /<[a-zA-Z/!]/.test(rendered);
  return {
    escapedPresent: rendered.includes(escaped),
    rawUnsafe: startsTag,
  };
}

describe("renderTemplate — XSS fuzz", () => {
  const template = `
# Agreement
Firm: \${firm_name}
Client: \${client_name}
Scope: \${scope}
Signed by: \${signed_by}
Note: \${note}
  `.trim();

  const fields = ["firm_name", "client_name", "scope", "signed_by", "note"] as const;

  for (const field of fields) {
    for (const payload of XSS_PAYLOADS) {
      it(`escapes \${${field}} when input is ${JSON.stringify(payload).slice(0, 40)}…`, () => {
        const vars: Record<string, string> = Object.fromEntries(fields.map((f) => [f, "safe"]));
        vars[field] = payload;
        const out = renderTemplate(template, vars);
        const { escapedPresent, rawUnsafe } = rawIsEscaped(out, payload);
        expect(escapedPresent, `escaped form of payload must appear in output`).toBe(true);
        expect(rawUnsafe, `raw HTML/JS must not survive; got:\n${out}`).toBe(false);
      });
    }
  }

  it("renderTemplate default (no options) escapes by default", () => {
    const out = renderTemplate("Hi ${x}", { x: "<b>boom</b>" });
    expect(out).toContain("&lt;b&gt;");
    expect(out).not.toContain("<b>");
  });

  it("renderTemplate with { escapeValues: false } opts IN to raw — verifies the flag exists but must not be the default", () => {
    const out = renderTemplate("Hi ${x}", { x: "<b>boom</b>" }, { escapeValues: false });
    expect(out).toContain("<b>boom</b>");
  });
});

describe("renderContractMarkdown — every ContractVars field escaped", () => {
  // Every string-valued field in ContractVars gets fuzzed with a payload.
  // `signedDate` is a Date (used via toDateString), `defaultDepositPctBps`
  // is a number, `totalCents` is a number — those are non-injection.
  const template = `
Firm: \${firm_name}
UEN: \${firm_uen}
Client: \${client_name}
Client address: \${client_address}
Project: \${project_name}
Project address: \${project_address}
Scope: \${scope_summary}
Payment: \${payment_schedule_text}
Timeline: \${timeline_text}
CaseTrust: \${casetrust_block}
Signed at: \${signed_location}
Signed by: \${signed_by_name}
Total: \${total_sgd}
GST rate: \${gst_rate}
Signed: \${signed_date}
  `.trim();

  const baseVars: ContractVars = {
    firm: { name: "Clean Firm", uen: "123", casetrustRegistered: true, casetrustNumber: "CT001", defaultDepositPctBps: 5000 },
    client: { name: "Clean Client", address: "1 Safe Rd" },
    project: { name: "Clean Proj", address: "2 Safe Rd" },
    quote: { totalCents: 10_000_00, scopeSummary: "Renovate kitchen", timeline: "6 weeks" },
    signedLocation: "Singapore",
    signedDate: new Date("2025-01-01"),
    signedByName: "Jane Doe",
  };

  // String-valued leaves in ContractVars that flow through renderTemplate unescaped in markdown.
  const mutations: Array<{ label: string; apply: (v: ContractVars, payload: string) => ContractVars }> = [
    { label: "firm.name",              apply: (v, p) => ({ ...v, firm: { ...v.firm, name: p } }) },
    { label: "firm.uen",               apply: (v, p) => ({ ...v, firm: { ...v.firm, uen: p } }) },
    { label: "firm.casetrustNumber",   apply: (v, p) => ({ ...v, firm: { ...v.firm, casetrustNumber: p } }) },
    { label: "client.name",            apply: (v, p) => ({ ...v, client: { ...v.client, name: p } }) },
    { label: "client.address",         apply: (v, p) => ({ ...v, client: { ...v.client, address: p } }) },
    { label: "project.name",           apply: (v, p) => ({ ...v, project: { ...v.project, name: p } }) },
    { label: "project.address",        apply: (v, p) => ({ ...v, project: { ...v.project, address: p } }) },
    { label: "quote.scopeSummary",     apply: (v, p) => ({ ...v, quote: { ...v.quote, scopeSummary: p } }) },
    { label: "quote.timeline",         apply: (v, p) => ({ ...v, quote: { ...v.quote, timeline: p } }) },
    { label: "signedLocation",         apply: (v, p) => ({ ...v, signedLocation: p }) },
    { label: "signedByName",           apply: (v, p) => ({ ...v, signedByName: p }) },
  ];

  for (const m of mutations) {
    for (const payload of XSS_PAYLOADS) {
      it(`${m.label} with XSS payload ${JSON.stringify(payload).slice(0, 40)}… is escaped`, () => {
        const vars = m.apply(baseVars, payload);
        const out = renderContractMarkdown(template, vars);
        const { rawUnsafe } = rawIsEscaped(out, payload);
        expect(rawUnsafe, `raw HTML/JS must not survive via ${m.label}; got:\n${out}`).toBe(false);
      });
    }
  }
});
