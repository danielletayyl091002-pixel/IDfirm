/** Compose contract template vars and render; all client strings escaped. */
import { renderTemplate, type TemplateVars } from "./template";
import { centsToSgd } from "@/lib/utils";
import { GST_RATE_BPS } from "@/lib/finance/gst";
import { computeDeposit } from "@/lib/finance/rounding";

export type ContractVars = {
  firm: { name: string; uen: string | null; casetrustRegistered: boolean; casetrustNumber: string | null; defaultDepositPctBps: number };
  client: { name: string; address: string | null };
  project: { name: string; address: string | null };
  quote: { totalCents: number; scopeSummary: string | null; timeline: string | null };
  signedLocation: string;
  signedDate: Date;
  signedByName: string | null;
};

export function buildContractVars(v: ContractVars): TemplateVars {
  const { depositCents, remainingCents } = computeDeposit(v.quote.totalCents, v.firm.defaultDepositPctBps);
  const depositPct = (v.firm.defaultDepositPctBps / 100).toFixed(0);
  const scheduleText = `Deposit of ${depositPct}% (SGD ${centsToSgd(depositCents)}) upon signing. Balance of SGD ${centsToSgd(remainingCents)} payable on completion.`;
  const casetrustBlock = v.firm.casetrustRegistered && v.firm.casetrustNumber
    ? `This Agreement is subject to CaseTrust standards. CaseTrust registration: ${v.firm.casetrustNumber}.`
    : "";
  return {
    firm_name: v.firm.name,
    firm_uen: v.firm.uen ?? "—",
    client_name: v.client.name,
    client_address: v.client.address ?? "—",
    project_name: v.project.name,
    project_address: v.project.address ?? "—",
    scope_summary: v.quote.scopeSummary ?? "As per attached quotation.",
    total_sgd: centsToSgd(v.quote.totalCents),
    gst_rate: (GST_RATE_BPS / 100).toFixed(0),
    payment_schedule_text: scheduleText,
    timeline_text: v.quote.timeline ?? "As mutually agreed in writing.",
    casetrust_block: casetrustBlock,
    signed_location: v.signedLocation,
    signed_date: v.signedDate.toDateString(),
    signed_by_name: v.signedByName ?? "(to be signed)",
  };
}

export function renderContractMarkdown(template: string, v: ContractVars): string {
  return renderTemplate(template, buildContractVars(v), { escapeValues: true });
}
