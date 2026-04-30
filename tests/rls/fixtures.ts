export const FIRM_A = "11111111-1111-1111-1111-111111111111";
export const FIRM_B = "22222222-2222-2222-2222-222222222222";

/** Every firm-scoped table with uniform RLS. Keep in sync with lib/db/schema.ts. */
export const FIRM_SCOPED_TABLES = [
  "users",
  "clients",
  "leads",
  "projects",
  "material_items",
  "labor_rates",
  "quotes",
  "quote_line_items",
  "contracts",
  "invoices",
  "client_portal_events",
  "memory_chunks",
  "agent_runs",
  "vendors",
  "purchase_orders",
  "po_line_items",
  "goods_received_notes",
  "grn_line_items",
  "supplier_invoices",
  "supplier_invoice_line_items",
  "payment_runs",
  "payment_run_items",
  "ingestion_sources",
  "documents",
  "events",
  "integrations",
  "sync_runs",
  "metrics_snapshots",
  "report_runs",
  "firm_contract_templates",
  "comms_messages",
  // ── Slice 3E: Subcontractors ─────────────────────────────────────
  "subcontractors",
  "subcontractor_workers",
  "subcontractor_rate_cards",
  "subcontractor_project_assignments",
  "subcontractor_availability",
  "subcontractor_compliance_docs",
  "subcontractor_ratings",
  // ── Slice 3D.2-A: CaseTrust + MOM + safety ──────────────────────
  // NOTE: dispute_events is append-only (SELECT+INSERT only), tested via
  // per-table SELECT denial below; not included here so Cases C/F skip it.
  "casetrust_disputes",
  "deposit_protections",
  "deposit_release_milestones",
  "workplace_incidents",
  // ── Slice 3F-A: File UX foundation ─────────────────────────────────
  "document_folders",
  "document_versions",
  // ── Slice 3H-A: Client lifecycle foundation ────────────────────────
  "client_touchpoints",
  "dlp_records",
  "defects",
  "maintenance_contracts",
  "maintenance_visits",
  "upsell_opportunities",
] as const;

export const NON_ID_FIRM_SCOPED_TABLES = [
  "number_sequences", "subcontractor_metrics", "incident_attachments",
  // ── Slice 3G Part B: Financial intelligence snapshots (composite PK) ─
  "project_financial_metrics", "cashflow_forecasts",
  "vendor_concentration", "subcontractor_concentration", "ar_aging_per_client",
  // ── Slice 3H-A: Client lifecycle composite-PK ────────────────────
  "defect_attachments", "referral_credits",
] as const;

/** Tables with bespoke policies — asserted separately in the test. */
export const BESPOKE_RLS_TABLES = ["report_definitions"] as const;
