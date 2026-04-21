/**
 * Per-firm, per-workflow agent-mode toggle. Default is 'manual' for every
 * workflow. Flipping to 'agent' only takes effect when the relevant API
 * key is present in .env — isAgentEnabled() gates on both.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { firms } from "@/lib/db/schema";

export const WORKFLOW_KEYS = [
  "quotation",
  "contract",
  "procurement",
  "document_ingestion",
  "reporting",
  "client_comms",
  "lead_qualification",
  "variation",
] as const;
export type WorkflowKey = (typeof WORKFLOW_KEYS)[number];

export const WORKFLOW_INFO: Record<WorkflowKey, { name: string; manual: string; agent: string }> = {
  quotation:          { name: "Quotation drafting",        manual: "Designer drafts line items by picking from the library.", agent: "Claude drafts from qualified-lead scope; designer reviews." },
  contract:           { name: "Contract generation",       manual: "Deterministic template substitution.",                    agent: "(Phase 3) Claude personalises clauses." },
  procurement:        { name: "Purchase-order drafting",   manual: "Designer picks line items from quote / library.",         agent: "(Stub) Suggests vendor + pre-fills PO." },
  document_ingestion: { name: "Document classifier",       manual: "Designer picks doc type and enters fields.",               agent: "(Stub) Auto-classifies + extracts fields." },
  reporting:          { name: "Reporting & insights",      manual: "Deterministic SQL aggregations + CSV export.",             agent: "(Phase 3) NL Q&A over reports." },
  client_comms:       { name: "Client update composer",    manual: "Designer writes the message body.",                        agent: "(Stub) Drafts from recent events." },
  lead_qualification: { name: "Lead qualification scoring", manual: "Designer moves lead new → qualified manually.",           agent: "(Stub) Classifies hot/warm/cold." },
  variation:          { name: "Variation-order drafting",  manual: "Designer edits line items manually.",                      agent: "(Phase 3) Claude drafts from change request." },
};

type ModeMap = Partial<Record<WorkflowKey, "manual" | "agent">>;

export function apiKeysPresent(): { anthropic: boolean; openai: boolean } {
  return { anthropic: !!process.env.ANTHROPIC_API_KEY, openai: !!process.env.OPENAI_API_KEY };
}
function hasAnyKey() { const k = apiKeysPresent(); return k.anthropic || k.openai; }

export async function isAgentEnabled(firmId: string, workflow: WorkflowKey): Promise<boolean> {
  const [firm] = await db.select({ modes: firms.agentModes }).from(firms).where(eq(firms.id, firmId));
  if (!firm) return false;
  const modes = (firm.modes as ModeMap) ?? {};
  return modes[workflow] === "agent" && hasAnyKey();
}

export async function getAgentModes(firmId: string): Promise<Record<WorkflowKey, "manual" | "agent">> {
  const [firm] = await db.select({ modes: firms.agentModes }).from(firms).where(eq(firms.id, firmId));
  const stored = ((firm?.modes as ModeMap) ?? {});
  const out = {} as Record<WorkflowKey, "manual" | "agent">;
  for (const k of WORKFLOW_KEYS) out[k] = stored[k] === "agent" ? "agent" : "manual";
  return out;
}

export async function setAgentMode(firmId: string, workflow: WorkflowKey, mode: "manual" | "agent"): Promise<void> {
  const current = await getAgentModes(firmId);
  current[workflow] = mode;
  await db.update(firms).set({ agentModes: current }).where(eq(firms.id, firmId));
}
