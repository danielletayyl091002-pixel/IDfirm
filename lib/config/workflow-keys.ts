/**
 * Client-safe constants for the agent-mode toggle. No DB access, no
 * postgres imports — safe to import from any "use client" component.
 * Server-side helpers (isAgentEnabled, setAgentMode, getAgentModes) live
 * in lib/config/agent-mode.ts and must only be imported from server code.
 */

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
