/**
 * Minimal router. Phase 1 dispatches by explicit handler — no LLM in the
 * routing decision. Phase 2 can add classifier-based routing if the
 * handler list gets big enough to warrant it.
 *
 * Every agent entry is re-exported from here so routes and server actions
 * go through a single surface. This file is exempt from the "agent file
 * cannot import siblings" audit check.
 */

export { runQuotationAgent, QuotationAgentRunInputSchema } from "./quotation";
export type { QuotationAgentRunInput, QuotationAgentRunOutput } from "./quotation";
