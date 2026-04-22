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

## Phase 3 — deferred from Phase 2 close (slice 2D)

- Event-based stage timestamps on pipeline report (qualified→quoted, quoted→sent, sent→accepted). Currently only new→qualified is computed.
- Real WhatsApp / email delivery for comms_messages (status='queued' today). Adapter in lib/comms/ when channels land.
- Real e-signature (DocuSign / Dropbox Sign) — current Phase 1 portal sign is name + IP capture only.
- Real payment rail (HitPay / Stripe SG). Current payment_runs.execute marks invoices paid manually with payment_method='manual'.
- Xero sync — bidirectional for supplier_invoices and customer invoices. `integrations` table already exists; wire OAuth + sync_runs.
- Click-through filtering on report charts (drill-down from a bar to its underlying rows). Charts are informational only.
- NL Q&A layer over reports (agent mode). Report narrator stub exists but returns not_implemented.
- Line-level GRN ↔ PO ↔ invoice mapping. Current 3-way match matches invoice-line → PO-line only; receipt side is aggregate.
- Real signed URLs via Supabase Storage — replace the /api/documents/download proxy used in Phase 2 disk storage.
- Promote audit checks 8 + 9 (agent stubs tested, firm-scoped route uses withFirm) from DEFERRED to PASS/FAIL.

## Captured From External Reviews (not active work)

### From VA service infographic review, 2026-04-21

Features identified as generic back-office capabilities. Mapped against built status. Two items are real Phase 3 candidates IF pilot firm requests:

- Calendar Management — Google Calendar OAuth, meeting scheduler on lead detail, auto-reminders for qualification flow. Phase 3. Depends on real auth.
- Email Management — IMAP ingestion to Comms Center, email classifier agent auto-tagging to projects/leads. Phase 3. Depends on WhatsApp Business API unified-inbox strategy.

Rejected:
- Social Media Assistance — not relevant for ID firm back-office (B2B services, not consumer brand).

Already built (no action):
- Data Entry (library, leads, vendors CRUD)
- CRM (leads, clients, portal events, follow-ups via comms)
- Invoice & Billing (full lifecycle, SG-compliant)
- Reporting (5 reports live)

Already partial:
- Client Communication (Comms Center manual; real email/WhatsApp = Phase 3)
- Document Preparation (quotes/contracts/invoices/POs/GRNs auto-PDFed; meeting notes = Phase 3 if needed)
- File Organization (documents table + storage; Google Drive/Dropbox = Phase 3 if needed)
