# BACKLOG

Items captured from external reviews and design conversations. Not active work. Promoted to Phase tickets when scheduled.

## Rules

Two filters for any new item added here:
1. Does this change what the current Phase builds? If yes, reject unless the current Phase plan is wrong.
2. Does the pilot firm care about this in week 1 of use? If no, it is Phase 2+.

## Phase 1 Refinements (active phase — add only if blocking)

- GST math must be a pure function, never LLM-computed. Add `lib/finance/gst.ts` before the quotation agent lands. Use it in quote total calculation.
- All agent outputs include `confidence_score` (0–1) and `needs_human_review` (bool) fields. Enforce via Zod schema at agent I/O boundary.

## Phase 2 Schema Additions

- `invoices.peppol_ready` (bool), `invoices.peppol_payload` (jsonb nullable) — fields exist now, populated when Peppol integration lands
- `vendors.uen` (text, validated via regex), `vendors.gst_registered` (bool)
- `firms.retention_policy_years` (int, default 7)
- `firms.data_residency` (text, default 'SG')

## Phase 2+ Roadmap Confirmations

- Peppol / InvoiceNow integration — Phase 2, after Xero sync works
- MyInfo Business for KYC-lite client onboarding — Phase 3
- BCA / HDB permit form drafting — Phase 4 (compliance agent)
- Bilingual drafting (EN / ZH / MY) — Phase 3
- Receipt OCR / expense categorization — explicitly deprioritized. Commodity feature (Dext, Hubdoc). Not a differentiator for ID firms.

## External Expertise Gates

- Before first real invoice ships: 1-hour review with SG-licensed accountant on GST math, invoice number format, retention rules
- Before compliance agent ships: 1-hour review with someone who has filed HDB renovation permits in the last 12 months
- Before processing payments: PDPA review with a Singapore data protection lawyer or DPO consultant

## Rejected Suggestions (documented so they do not re-surface)

- Pivoting Phase 1 to receipt OCR / expense management — commodity, not the pain point. Pilot firms bleed time on quotes, not receipts.
- Switching orchestration to LangGraph / CrewAI — custom supervisor is working, adding a framework adds dependency surface without solving a problem we have.
- Autonomous tax filing or autonomous bank transfers — not in scope at any phase. Human approval gate is permanent.
