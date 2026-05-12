import {
  pgTable,
  uuid,
  text,
  timestamp,
  date,
  bigint,
  boolean,
  integer,
  jsonb,
  pgEnum,
  index,
  vector,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * moneyCents — the ONLY sanctioned way to declare a money column.
 * Storage: int4 SGD cents. Max ~$21M SGD per row; fits JS Number safely.
 * The audit:phase1 lint rejects numeric/decimal/real/double precision/float
 * in this file, so all money MUST go through this helper.
 */
export const moneyCents = (name: string) => integer(name);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const userRole = pgEnum("user_role", [
  "owner", "senior_designer", "designer", "admin",
  "draftsperson", "site_supervisor", "contractor_external",
]);
export type UserRole = (typeof userRole.enumValues)[number];
export const propertyType = pgEnum("property_type", ["hdb", "condo", "landed", "commercial"]);

// ─── 0018_property_classification ──────────────────────────────────────
export const propertyCategory = pgEnum("property_category", [
  "hdb", "condo", "apartment_non_strata", "cluster_house",
  "landed_terrace", "landed_semi_detached", "landed_detached", "landed_bungalow",
  "good_class_bungalow", "penthouse", "townhouse", "walkup_apartment",
  "shophouse_residential", "shophouse_commercial_conservation",
  "commercial_office", "commercial_retail", "commercial_fnb",
  "industrial", "mixed_use", "other",
]);
export type PropertyCategory = (typeof propertyCategory.enumValues)[number];

export const hdbSubtype = pgEnum("hdb_subtype", [
  "bto", "resale", "sale_of_balance", "executive_condominium",
  "design_build_sell_scheme", "executive_maisonette", "jumbo", "not_applicable",
]);
export type HdbSubtype = (typeof hdbSubtype.enumValues)[number];

export const hdbRoomType = pgEnum("hdb_room_type", [
  "one_room", "two_room", "three_room", "four_room", "five_room",
  "executive", "jumbo", "multi_generation", "studio_apartment", "not_applicable",
]);
export type HdbRoomType = (typeof hdbRoomType.enumValues)[number];

export const tenureType = pgEnum("tenure_type", [
  "freehold", "leasehold_99", "leasehold_999", "leasehold_103",
  "leasehold_other", "unknown",
]);
export type TenureType = (typeof tenureType.enumValues)[number];
export const leadStatus = pgEnum("lead_status", ["new", "qualified", "quoted", "won", "lost"]);
export const leadSource = pgEnum("lead_source", [
  "web", "whatsapp", "referral", "other",
  // gap-hunt slice schema-fixes (migration 0024): manual-add channels +
  // public intake "how did you hear about us" channels.
  "phone", "walk_in", "partner", "social_media", "print_advertising",
]);
export const projectStatus = pgEnum("project_status", ["active", "on_hold", "completed", "cancelled"]);
export const quoteStatus = pgEnum("quote_status", [
  "draft", "pending_approval", "approved",
  "sent", "viewed", "accepted", "rejected", "expired",
]);
export const quoteKind = pgEnum("quote_kind", ["original", "variation"]);
export const contractStatus = pgEnum("contract_status", ["draft", "sent", "signed"]);
export type ContractStatus = (typeof contractStatus.enumValues)[number];
export const invoiceType = pgEnum("invoice_type", ["deposit", "progress", "final", "variation"]);
export const invoiceStatus = pgEnum("invoice_status", ["draft", "sent", "paid", "cancelled"]);
export const laborUnit = pgEnum("labor_unit", ["per_sqft", "per_day", "lump_sum"]);
export const memorySourceType = pgEnum("memory_source_type", ["quote", "contract", "project_note"]);
export const portalEventType = pgEnum("portal_event_type", ["viewed", "commented", "accepted", "rejected"]);

export const projectPhase = pgEnum("project_phase", [
  "briefing", "design_concept", "design_development", "permit_submission",
  "demolition", "carpentry", "tiling_flooring", "plumbing", "electrical",
  "painting", "finishing", "installation", "handover", "defect_liability",
  "closed",
]);
export const milestoneStatus = pgEnum("milestone_status", ["pending", "in_progress", "completed", "blocked", "skipped"]);
export const milestoneType = pgEnum("milestone_type", [
  "phase_start", "phase_complete", "client_signoff", "permit_filed",
  "permit_approved", "delivery", "inspection", "payment_due", "custom",
]);

export const firms = pgTable("firms", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  uen: text("uen"),
  casetrustNumber: text("casetrust_number"),
  casetrustRegistered: boolean("casetrust_registered").notNull().default(false),
  gstRegistered: boolean("gst_registered").notNull().default(true),
  invoiceNumberPrefix: text("invoice_number_prefix").notNull().default("FIRM"),
  defaultDepositPctBps: integer("default_deposit_pct_bps").notNull().default(2000),
  agentModes: jsonb("agent_modes").notNull().default({}),
  // Slice 3F-A — file UX foundation
  maxFileSizeMb: integer("max_file_size_mb").notNull().default(25),
  allowedFileTypes: text("allowed_file_types").array().notNull()
    .default(sql`ARRAY['pdf','jpg','jpeg','png','webp','gif','docx','xlsx','csv','txt','dwg','dxf']::text[]`),
  // Slice 3H-A — Client Lifecycle foundation
  tierThresholds: jsonb("tier_thresholds").notNull()
    .default(sql`'{"vip_min_cents": 20000000, "standard_min_cents": 5000000}'::jsonb`),
  touchpointSchedule: jsonb("touchpoint_schedule").notNull()
    .default(sql`'{"days_after_handover": [30, 60, 90, 180, 365]}'::jsonb`),
  dlpDefaultMonths: integer("dlp_default_months").notNull().default(12),
  responseSlaByTier: jsonb("response_sla_by_tier").notNull()
    .default(sql`'{"vip": 4, "standard": 24, "one_off": 48, "prospect": 24}'::jsonb`),
  // Slice multi-role-audit (B1) — see lib/auth/visibility-policy.md.
  // Default 'firm_open' preserves current behavior (all firm members see
  // all firm-scoped rows). 'designer_partitioned' is reserved.
  visibilityModel: text("visibility_model").notNull().default("firm_open"),
  ...timestamps,
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: userRole("role").notNull().default("designer"),
    // 0015_roles_permissions_approvals:
    invitedByUserId: uuid("invited_by_user_id"),
    invitedAt: timestamp("invited_at", { withTimezone: true }),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    externalFirmName: text("external_firm_name"),
    ...timestamps,
  },
  (t) => [index("users_firm_id_idx").on(t.firmId)]
);

// ─── 0023_client_lifecycle enums (pre-declared so clients table can reference) ──
export const clientTier = pgEnum("client_tier", ["vip", "standard", "one_off", "prospect"]);
export type ClientTier = (typeof clientTier.enumValues)[number];

export const touchpointType = pgEnum("touchpoint_type", [
  "check_in", "defect_review", "maintenance_offer", "referral_request",
  "anniversary", "post_handover_survey", "custom",
]);
export type TouchpointType = (typeof touchpointType.enumValues)[number];

export const touchpointStatus = pgEnum("touchpoint_status", [
  "scheduled", "sent", "completed", "skipped", "cancelled",
]);
export type TouchpointStatus = (typeof touchpointStatus.enumValues)[number];

export const dlpStatus = pgEnum("dlp_status", ["active", "extended", "closed", "waived"]);
export type DlpStatus = (typeof dlpStatus.enumValues)[number];

export const defectStatus = pgEnum("defect_status", [
  "reported", "under_review", "fix_scheduled", "fixed", "disputed", "closed",
]);
export type DefectStatus = (typeof defectStatus.enumValues)[number];

export const defectSeverity = pgEnum("defect_severity", ["cosmetic", "minor", "major", "critical"]);
export type DefectSeverity = (typeof defectSeverity.enumValues)[number];

export const maintenanceFrequency = pgEnum("maintenance_frequency", [
  "annual", "semi_annual", "quarterly", "monthly", "on_demand",
]);
export type MaintenanceFrequency = (typeof maintenanceFrequency.enumValues)[number];

export const maintenanceServiceType = pgEnum("maintenance_service_type", [
  "aircon_servicing", "touchup_painting", "deep_clean", "plumbing_check",
  "electrical_check", "pest_control", "general", "custom",
]);
export type MaintenanceServiceType = (typeof maintenanceServiceType.enumValues)[number];

export const maintenanceContractStatus = pgEnum("maintenance_contract_status", [
  "draft", "active", "paused", "expired", "cancelled", "renewing",
]);
export type MaintenanceContractStatus = (typeof maintenanceContractStatus.enumValues)[number];

export const upsellStatus = pgEnum("upsell_status", [
  "identified", "contacted", "qualified", "proposed", "won", "lost", "on_hold",
]);
export type UpsellStatus = (typeof upsellStatus.enumValues)[number];

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    address: text("address"),
    pdpaConsentAt: timestamp("pdpa_consent_at", { withTimezone: true }),
    // Slice 3H-A — Client Lifecycle foundation
    tier: clientTier("tier").notNull().default("prospect"),
    tierOverride: boolean("tier_override").notNull().default(false),
    lifetimeValueCents: bigint("lifetime_value_cents", { mode: "number" }).notNull().default(0),
    projectCount: integer("project_count").notNull().default(0),
    referredByClientId: uuid("referred_by_client_id"),
    referralSource: text("referral_source"),
    referredByUserId: uuid("referred_by_user_id"),
    responseSlaHours: integer("response_sla_hours").notNull().default(24),
    lastEngagedAt: timestamp("last_engaged_at", { withTimezone: true }),
    nextTouchpointDueAt: timestamp("next_touchpoint_due_at", { withTimezone: true }),
    notesRelationship: text("notes_relationship"),
    ...timestamps,
  },
  (t) => [index("clients_firm_id_idx").on(t.firmId)]
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    source: leadSource("source").notNull().default("web"),
    rawInput: jsonb("raw_input").notNull(),
    // Slice 3D.1.5: structured property classification.
    propertyCategory: propertyCategory("property_category").notNull().default("other"),
    hdbSubtype: hdbSubtype("hdb_subtype").notNull().default("not_applicable"),
    hdbRoomType: hdbRoomType("hdb_room_type").notNull().default("not_applicable"),
    floorAreaSqft: integer("floor_area_sqft"),
    floorLevel: integer("floor_level"),
    yearBuilt: integer("year_built"),
    tenure: tenureType("tenure").notNull().default("unknown"),
    leaseRemainingYears: integer("lease_remaining_years"),
    mopStatus: text("mop_status").notNull().default("unknown"),
    conservationStatus: boolean("conservation_status").notNull().default(false),
    strataManaged: boolean("strata_managed").notNull().default(false),
    scopeSummary: text("scope_summary"),
    budgetBandMinCents: moneyCents("budget_band_min_cents"),
    budgetBandMaxCents: moneyCents("budget_band_max_cents"),
    timeline: text("timeline"),
    status: leadStatus("status").notNull().default("new"),
    qualifiedAt: timestamp("qualified_at", { withTimezone: true }),
    assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }),
    pdpaConsentAt: timestamp("pdpa_consent_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("leads_firm_id_idx").on(t.firmId)]
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    clientId: uuid("client_id").notNull().references(() => clients.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    propertyAddress: text("property_address"),
    status: projectStatus("status").notNull().default("active"),
    // Added 0012_project_execution.sql:
    currentPhase: projectPhase("current_phase").notNull().default("briefing"),
    startDate: date("start_date"),
    targetCompletionDate: date("target_completion_date"),
    actualCompletionDate: date("actual_completion_date"),
    // moneyCents is int4; budget uses bigint because contract values can exceed $21M.
    budgetTotalCents: bigint("budget_total_cents", { mode: "number" }).notNull().default(0),
    statusOverrideReason: text("status_override_reason"),
    ownerUserId: uuid("owner_user_id"),
    siteSupervisorUserId: uuid("site_supervisor_user_id"),
    // 0015_roles_permissions_approvals:
    assignedDesignerUserIds: uuid("assigned_designer_user_ids").array().notNull().default(sql`ARRAY[]::uuid[]`),
    projectAccessList: uuid("project_access_list").array().notNull().default(sql`ARRAY[]::uuid[]`),
    // Slice 3D.1.5: structured property classification mirrored from lead.
    propertyCategory: propertyCategory("property_category").notNull().default("other"),
    hdbSubtype: hdbSubtype("hdb_subtype").notNull().default("not_applicable"),
    hdbRoomType: hdbRoomType("hdb_room_type").notNull().default("not_applicable"),
    floorAreaSqft: integer("floor_area_sqft"),
    floorLevel: integer("floor_level"),
    yearBuilt: integer("year_built"),
    tenure: tenureType("tenure").notNull().default("unknown"),
    leaseRemainingYears: integer("lease_remaining_years"),
    mopStatus: text("mop_status").notNull().default("unknown"),
    conservationStatus: boolean("conservation_status").notNull().default(false),
    strataManaged: boolean("strata_managed").notNull().default(false),
    permitAdvisories: jsonb("permit_advisories").notNull().default(sql`'[]'::jsonb`),
    ...timestamps,
  },
  (t) => [index("projects_firm_id_idx").on(t.firmId)]
);

export const projectMilestones = pgTable(
  "project_milestones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    phase: projectPhase("phase").notNull(),
    milestoneType: milestoneType("milestone_type").notNull().default("custom"),
    title: text("title").notNull(),
    description: text("description"),
    targetDate: date("target_date"),
    completedDate: date("completed_date"),
    status: milestoneStatus("status").notNull().default("pending"),
    requiresClientSignoff: boolean("requires_client_signoff").notNull().default(false),
    signedOffAt: timestamp("signed_off_at", { withTimezone: true }),
    signedOffByName: text("signed_off_by_name"),
    assignedToUserId: uuid("assigned_to_user_id"),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("project_milestones_project_idx").on(t.firmId, t.projectId, t.sortOrder),
    index("project_milestones_phase_idx").on(t.firmId, t.projectId, t.phase),
  ]
);

export const projectPhaseTransitions = pgTable(
  "project_phase_transitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    fromPhase: projectPhase("from_phase"),
    toPhase: projectPhase("to_phase").notNull(),
    transitionedAt: timestamp("transitioned_at", { withTimezone: true }).notNull().defaultNow(),
    transitionedByUserId: uuid("transitioned_by_user_id").notNull(),
    notes: text("notes"),
  },
  (t) => [index("project_phase_transitions_project_idx").on(t.firmId, t.projectId, t.transitionedAt)]
);

export const materialItems = pgTable(
  "material_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    sku: text("sku"),
    description: text("description").notNull(),
    unit: text("unit").notNull(),
    unitCostCents: moneyCents("unit_cost_cents").notNull(),
    markupPctBps: integer("markup_pct_bps").notNull().default(3000),
    vendor: text("vendor"),
    leadTimeDays: integer("lead_time_days"),
    hdbApproved: boolean("hdb_approved").notNull().default(false),
    tags: text("tags").array().notNull().default(sql`ARRAY[]::text[]`),
    ...timestamps,
  },
  (t) => [index("material_items_firm_id_idx").on(t.firmId)]
);

export const laborRates = pgTable(
  "labor_rates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    trade: text("trade").notNull(),
    rateCents: moneyCents("rate_cents").notNull(),
    unit: laborUnit("unit").notNull(),
    ...timestamps,
  },
  (t) => [index("labor_rates_firm_id_idx").on(t.firmId)]
);

export const quotes = pgTable(
  "quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    version: integer("version").notNull().default(1),
    status: quoteStatus("status").notNull().default("draft"),
    kind: quoteKind("kind").notNull().default("original"),
    parentQuoteId: uuid("parent_quote_id"),
    createdByUserId: uuid("created_by_user_id"),
    subtotalCents: moneyCents("subtotal_cents").notNull().default(0),
    gstCents: moneyCents("gst_cents").notNull().default(0),
    totalCents: moneyCents("total_cents").notNull().default(0),
    marginPctBps: integer("margin_pct_bps").notNull().default(0),
    generatedByAgent: boolean("generated_by_agent").notNull().default(false),
    agentRunId: uuid("agent_run_id"),
    pdfUrl: text("pdf_url"),
    portalToken: text("portal_token").unique(),
    portalTokenExpiresAt: timestamp("portal_token_expires_at", { withTimezone: true }),
    lastDesignerViewedAt: timestamp("last_designer_viewed_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("quotes_firm_id_idx").on(t.firmId), index("quotes_project_id_idx").on(t.projectId)]
);

export const quoteLineItems = pgTable(
  "quote_line_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id").notNull().references(() => quotes.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    category: text("category").notNull(),
    description: text("description").notNull(),
    qty: integer("qty").notNull(),
    unit: text("unit").notNull(),
    unitPriceCents: moneyCents("unit_price_cents").notNull(),
    totalCents: moneyCents("total_cents").notNull(),
    isVariation: boolean("is_variation").notNull().default(false),
    sourceMaterialId: uuid("source_material_id").references(() => materialItems.id, { onDelete: "set null" }),
    reasoning: text("reasoning"),
    confidenceScoreBps: integer("confidence_score_bps"),
    ...timestamps,
  },
  (t) => [index("quote_line_items_quote_id_idx").on(t.quoteId)]
);

export const contracts = pgTable(
  "contracts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id").notNull().references(() => quotes.id, { onDelete: "cascade" }),
    status: contractStatus("status").notNull().default("draft"),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    signedByName: text("signed_by_name"),
    pdfUrl: text("pdf_url"),
    termsVersion: text("terms_version").notNull().default("v1"),
    templateVersion: text("template_version").notNull().default("v1"),
    agentRunId: uuid("agent_run_id"),
    currentValueCents: integer("current_value_cents").notNull().default(0),
    currentGstCents: integer("current_gst_cents").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("contracts_firm_id_idx").on(t.firmId)]
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    type: invoiceType("type").notNull(),
    amountCents: moneyCents("amount_cents").notNull(),
    gstCents: moneyCents("gst_cents").notNull(),
    totalCents: moneyCents("total_cents").notNull(),
    status: invoiceStatus("status").notNull().default("draft"),
    invoiceNumber: text("invoice_number"),
    paymentMethod: text("payment_method"),
    paymentReference: text("payment_reference"),
    variationQuoteId: uuid("variation_quote_id"),
    dueDate: timestamp("due_date", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    // gap-hunt schema-fixes (migration 0024): partial payments. paid_at
    // remains the "fully paid" sentinel; paid_amount_cents drives balance.
    paidAmountCents: bigint("paid_amount_cents", { mode: "number" }).notNull().default(0),
    ...timestamps,
  },
  (t) => [index("invoices_firm_id_idx").on(t.firmId)]
);

export const clientPortalEvents = pgTable(
  "client_portal_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id").notNull().references(() => quotes.id, { onDelete: "cascade" }),
    eventType: portalEventType("event_type").notNull(),
    payload: jsonb("payload").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("client_portal_events_quote_id_idx").on(t.quoteId)]
);

export const memoryChunks = pgTable(
  "memory_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    sourceType: memorySourceType("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: 1536 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("memory_chunks_firm_id_idx").on(t.firmId)]
);

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    agentName: text("agent_name").notNull(),
    input: jsonb("input").notNull(),
    output: jsonb("output"),
    tokensUsed: integer("tokens_used"),
    costUsdMicros: integer("cost_usd_micros"),
    durationMs: integer("duration_ms"),
    confidenceScoreBps: integer("confidence_score_bps"),
    needsHumanReview: boolean("needs_human_review").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("agent_runs_firm_id_idx").on(t.firmId)]
);

// =========================================================================
// Phase 2+ scaffolding. No application code reads or writes these tables in
// Phase 1 — declared here so RLS + migrations lock the foundation.
// =========================================================================

export const poStatus = pgEnum("po_status", ["draft", "sent", "acknowledged", "partial", "fulfilled", "cancelled"]);
export const grnCondition = pgEnum("grn_condition", ["ok", "damaged", "short", "over"]);
export const supplierInvoiceStatus = pgEnum("supplier_invoice_status", [
  "received", "matching", "matched", "discrepancy", "approved", "paid",
]);
export const paymentRunStatus = pgEnum("payment_run_status", [
  "draft", "scheduled", "processing", "completed", "failed", "cancelled",
]);
export const paymentRunItemStatus = pgEnum("payment_run_item_status", ["pending", "paid", "failed", "skipped"]);
export const docSourceChannel = pgEnum("doc_source_channel", ["email", "whatsapp", "upload", "drive", "api"]);
export const docRoutingStatus = pgEnum("doc_routing_status", ["pending", "routed", "failed", "manual"]);
export const ingestionChannelType = pgEnum("ingestion_channel_type", ["email", "whatsapp", "drive", "api"]);
export const integrationProvider = pgEnum("integration_provider", [
  "xero", "hubspot", "shopify", "plaid", "stripe", "hitpay", "other",
]);
export const integrationStatus = pgEnum("integration_status", ["connected", "disconnected", "error", "pending"]);
export const syncRunStatus = pgEnum("sync_run_status", ["running", "completed", "failed"]);
export const metricPeriodType = pgEnum("metric_period_type", ["daily", "weekly", "monthly", "quarterly", "yearly"]);

export const vendors = pgTable(
  "vendors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    uen: text("uen"),
    gstRegistered: boolean("gst_registered").notNull().default(false),
    paymentTermsDays: integer("payment_terms_days").notNull().default(30),
    bankAccount: text("bank_account"), // bytea in SQL; surfaced as base64 at the app boundary (Phase 2)
    contactEmail: text("contact_email"),
    xeroContactId: text("xero_contact_id"),
    /** Bidirectional vendor↔subcontractor link (slice 3E). FK added in 0019. */
    linkedSubcontractorId: uuid("linked_subcontractor_id"),
    ...timestamps,
  },
  (t) => [index("vendors_firm_id_idx").on(t.firmId)]
);

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "restrict" }),
    vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "restrict" }),
    status: poStatus("status").notNull().default("draft"),
    poNumber: text("po_number"),
    totalCents: moneyCents("total_cents").notNull().default(0),
    gstCents: moneyCents("gst_cents").notNull().default(0),
    currency: text("currency").notNull().default("SGD"),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    expectedDeliveryAt: timestamp("expected_delivery_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("purchase_orders_firm_id_idx").on(t.firmId)]
);

export const poLineItems = pgTable(
  "po_line_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    poId: uuid("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    qty: integer("qty").notNull(),
    unit: text("unit").notNull(),
    unitPriceCents: moneyCents("unit_price_cents").notNull(),
    totalCents: moneyCents("total_cents").notNull(),
    matchedInvoiceLineId: uuid("matched_invoice_line_id"),
    ...timestamps,
  },
  (t) => [index("po_line_items_po_id_idx").on(t.poId)]
);

export const goodsReceivedNotes = pgTable(
  "goods_received_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    poId: uuid("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "restrict" }),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    receivedByUserId: uuid("received_by_user_id").references(() => users.id, { onDelete: "set null" }),
    conditionNotes: text("condition_notes"),
    ...timestamps,
  },
  (t) => [index("goods_received_notes_firm_id_idx").on(t.firmId)]
);

export const grnLineItems = pgTable(
  "grn_line_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    grnId: uuid("grn_id").notNull().references(() => goodsReceivedNotes.id, { onDelete: "cascade" }),
    poLineId: uuid("po_line_id").notNull().references(() => poLineItems.id, { onDelete: "restrict" }),
    qtyReceived: integer("qty_received").notNull(),
    condition: grnCondition("condition").notNull().default("ok"),
    ...timestamps,
  },
  (t) => [index("grn_line_items_grn_id_idx").on(t.grnId)]
);

export const supplierInvoices = pgTable(
  "supplier_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "restrict" }),
    poId: uuid("po_id").references(() => purchaseOrders.id, { onDelete: "set null" }),
    status: supplierInvoiceStatus("status").notNull().default("received"),
    invoiceNumber: text("invoice_number").notNull(),
    invoiceDate: timestamp("invoice_date", { mode: "date" }).notNull(),
    dueDate: timestamp("due_date", { mode: "date" }),
    totalCents: moneyCents("total_cents").notNull(),
    gstCents: moneyCents("gst_cents").notNull().default(0),
    currency: text("currency").notNull().default("SGD"),
    sourceDocumentId: uuid("source_document_id"),
    extractedData: jsonb("extracted_data").notNull().default({}),
    matchConfidence: integer("match_confidence"),
    matchSource: text("match_source").notNull().default("manual"),
    matchResult: jsonb("match_result"),
    discrepancyReason: text("discrepancy_reason"),
    xeroInvoiceId: text("xero_invoice_id"),
    ...timestamps,
  },
  (t) => [index("supplier_invoices_firm_id_idx").on(t.firmId)]
);

export const supplierInvoiceLineItems = pgTable(
  "supplier_invoice_line_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    supplierInvoiceId: uuid("supplier_invoice_id")
      .notNull().references(() => supplierInvoices.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    qty: integer("qty").notNull(),
    unit: text("unit").notNull(),
    unitPriceCents: moneyCents("unit_price_cents").notNull(),
    totalCents: moneyCents("total_cents").notNull(),
    matchedPoLineId: uuid("matched_po_line_id").references(() => poLineItems.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("supplier_invoice_line_items_si_id_idx").on(t.supplierInvoiceId)]
);

export const paymentRuns = pgTable(
  "payment_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    status: paymentRunStatus("status").notNull().default("draft"),
    totalCents: moneyCents("total_cents").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("payment_runs_firm_id_idx").on(t.firmId)]
);

export const paymentRunItems = pgTable(
  "payment_run_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    paymentRunId: uuid("payment_run_id").notNull().references(() => paymentRuns.id, { onDelete: "cascade" }),
    supplierInvoiceId: uuid("supplier_invoice_id")
      .notNull().references(() => supplierInvoices.id, { onDelete: "restrict" }),
    amountCents: moneyCents("amount_cents").notNull(),
    status: paymentRunItemStatus("status").notNull().default("pending"),
    ...timestamps,
  },
  (t) => [index("payment_run_items_pr_id_idx").on(t.paymentRunId)]
);

export const ingestionSources = pgTable(
  "ingestion_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    channelType: ingestionChannelType("channel_type").notNull(),
    config: jsonb("config").notNull().default({}),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("ingestion_sources_firm_id_idx").on(t.firmId)]
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    sourceChannel: docSourceChannel("source_channel").notNull(),
    ingestionSourceId: uuid("ingestion_source_id")
      .references(() => ingestionSources.id, { onDelete: "set null" }),
    storagePath: text("storage_path").notNull(),
    mimeType: text("mime_type"),
    sizeBytes: integer("size_bytes"),
    sha256: text("sha256"),
    originalFilename: text("original_filename"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    classifierResult: jsonb("classifier_result").notNull().default({}),
    extractedData: jsonb("extracted_data").notNull().default({}),
    extractedDataSource: text("extracted_data_source").notNull().default("manual"),
    routingStatus: docRoutingStatus("routing_status").notNull().default("pending"),
    routedTo: jsonb("routed_to").notNull().default([]),
    // Exactly one associated_* is permitted at a time, enforced in SQL
    // via num_nonnulls() CHECK in migration 0009.
    associatedProjectId: uuid("associated_project_id"),
    associatedVendorId: uuid("associated_vendor_id"),
    associatedClientId: uuid("associated_client_id"),
    associatedQuoteId: uuid("associated_quote_id"),
    associatedSupplierInvoiceId: uuid("associated_supplier_invoice_id"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedByUserId: uuid("deleted_by_user_id"),
    // Slice 3F-A — file UX foundation
    folderId: uuid("folder_id"),
    currentVersionId: uuid("current_version_id"),
    originalFileSizeBytes: bigint("original_file_size_bytes", { mode: "number" }),
    originalMimeType: text("original_mime_type"),
    thumbnailUrl: text("thumbnail_url"),
    uploadSessionId: uuid("upload_session_id"),
    displayName: text("display_name"),
    ...timestamps,
  },
  (t) => [index("documents_firm_id_idx").on(t.firmId)]
);

// ─── 0022_file_ux ─────────────────────────────────────────────────────

export const documentFolders = pgTable(
  "document_folders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id"),
    parentFolderId: uuid("parent_folder_id"),
    name: text("name").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    systemDefault: boolean("system_default").notNull().default(false),
    createdByUserId: uuid("created_by_user_id"),
    ...timestamps,
  },
  (t) => [index("document_folders_tree_idx").on(t.firmId, t.projectId, t.parentFolderId, t.sortOrder)]
);

export const documentVersions = pgTable(
  "document_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    fileUrl: text("file_url").notNull(),
    thumbnailUrl: text("thumbnail_url"),
    mimeType: text("mime_type"),
    fileSizeBytes: bigint("file_size_bytes", { mode: "number" }),
    uploadedByUserId: uuid("uploaded_by_user_id"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    replacementReason: text("replacement_reason"),
    isCurrent: boolean("is_current").notNull().default(true),
  },
  (t) => [index("document_versions_doc_idx").on(t.firmId, t.documentId)]
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    subjectType: text("subject_type"),
    subjectId: uuid("subject_id"),
    payload: jsonb("payload").notNull().default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("events_firm_id_occurred_idx").on(t.firmId, t.occurredAt)]
);

export const integrations = pgTable(
  "integrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    provider: integrationProvider("provider").notNull(),
    status: integrationStatus("status").notNull().default("pending"),
    credentials: jsonb("credentials").notNull().default({}),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    syncCursor: text("sync_cursor"),
    ...timestamps,
  },
  (t) => [index("integrations_firm_id_idx").on(t.firmId)]
);

export const syncRuns = pgTable(
  "sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    integrationId: uuid("integration_id").notNull().references(() => integrations.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    status: syncRunStatus("status").notNull().default("running"),
    recordsSynced: integer("records_synced").notNull().default(0),
    error: text("error"),
  },
  (t) => [index("sync_runs_integration_id_idx").on(t.integrationId)]
);

export const metricsSnapshots = pgTable(
  "metrics_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    metricKey: text("metric_key").notNull(),
    periodType: metricPeriodType("period_type").notNull(),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    value: jsonb("value").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("metrics_snapshots_firm_metric_idx").on(t.firmId, t.metricKey)]
);

/**
 * report_definitions.firmId is NULLABLE — global templates live with firm_id=NULL.
 * Its RLS policy is bespoke (not loop-generated). See 0001_future_workflows.sql.
 */
export const reportDefinitions = pgTable(
  "report_definitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").references(() => firms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    spec: jsonb("spec").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("report_definitions_firm_id_idx").on(t.firmId)]
);

export const reportRuns = pgTable(
  "report_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    definitionId: uuid("definition_id").notNull().references(() => reportDefinitions.id, { onDelete: "cascade" }),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    outputUrl: text("output_url"),
    deliveredTo: jsonb("delivered_to").notNull().default([]),
  },
  (t) => [index("report_runs_firm_id_idx").on(t.firmId)]
);

export const numberSequences = pgTable(
  "number_sequences",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    type: text("type").notNull(),           // 'INV' | 'PO' | future 'GRN' etc.
    year: integer("year").notNull(),
    nextNumber: integer("next_number").notNull().default(1),
    ...timestamps,
  },
  (t) => [index("number_sequences_firm_idx").on(t.firmId)]
);

export const firmContractTemplates = pgTable(
  "firm_contract_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    version: text("version").notNull(),
    contentMd: text("content_md").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("firm_contract_templates_firm_idx").on(t.firmId)]
);

/**
 * Every firm-scoped table with a uniform RLS policy (firm_id = current_firm_id()).
 * Consumed by audit:phase1 and tests/rls/isolation.test.ts. Tables with
 * bespoke policies (report_definitions' nullable firm_id) are NOT in this list.
 */
export const FIRM_SCOPED_TABLES = [
  // Phase 1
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
  // Phase 2+ scaffolding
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
  // Phase 3
  "project_milestones",
  "project_phase_transitions",
  "notes",
  "tasks",
  "tags",
  "project_daily_logs",
  // Phase 3B
  "approvals",
  // Phase 3D.1
  "permits",
  "permit_events",
  // Phase 3E (subcontractors)
  "subcontractors",
  "subcontractor_workers",
  "subcontractor_rate_cards",
  "subcontractor_project_assignments",
  "subcontractor_availability",
  "subcontractor_compliance_docs",
  "subcontractor_ratings",
  // Phase 3D.2-A (CaseTrust + MOM + safety)
  "casetrust_disputes",
  "dispute_events",
  "deposit_protections",
  "deposit_release_milestones",
  "workplace_incidents",
  // Phase 3F-A (file UX foundation)
  "document_folders",
  "document_versions",
  // Phase 3H-A (client lifecycle foundation)
  "client_touchpoints",
  "dlp_records",
  "defects",
  "maintenance_contracts",
  "maintenance_visits",
  "upsell_opportunities",
] as const;

/** Firm-scoped but composite-PK — RLS policies identical, tested separately. */
export const NON_ID_FIRM_SCOPED_TABLES = [
  "number_sequences", "entity_tags",
  "vendor_metrics", "client_metrics", "project_metrics", "designer_metrics",
  "contractor_project_access",
  "subcontractor_metrics",
  "incident_attachments",
  // Phase 3G Part B (financial intelligence snapshots)
  "project_financial_metrics",
  "cashflow_forecasts",
  "vendor_concentration",
  "subcontractor_concentration",
  "ar_aging_per_client",
  // Phase 3H-A (client lifecycle composite-PK)
  "defect_attachments",
  "referral_credits",
] as const;

export const commsMessages = pgTable(
  "comms_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    projectId: uuid("project_id"),
    direction: text("direction").notNull(),              // 'inbound' | 'outbound'
    channel: text("channel").notNull(),                  // portal | email | whatsapp | sms | phone_note
    subject: text("subject"),
    body: text("body").notNull(),
    authorUserId: uuid("author_user_id"),
    relatedQuoteId: uuid("related_quote_id"),
    relatedContractId: uuid("related_contract_id"),
    relatedInvoiceId: uuid("related_invoice_id"),
    status: text("status").notNull().default("queued"),  // queued | sent | failed | delivered | read
    sentAt: timestamp("sent_at", { withTimezone: true }),
    externalMessageId: text("external_message_id"),
    ...timestamps,
  },
  (t) => [index("comms_messages_firm_created_idx").on(t.firmId, t.createdAt)]
);

/** Tables with bespoke RLS policies — tested separately. */
export const BESPOKE_RLS_TABLES = ["report_definitions", "permit_requirements", "property_attribute_rules"] as const;

// ─── 0017_permits ─────────────────────────────────────────────────────

export const permitType = pgEnum("permit_type", [
  "hdb_renovation_permit",
  "hdb_permit_to_renovate",
  "bca_building_plan",
  "bca_building_works",
  "mcst_approval",
  "other",
]);
export type PermitType = (typeof permitType.enumValues)[number];

export const permitStatus = pgEnum("permit_status", [
  "not_required",
  "required_not_started",
  "drafting",
  "pending_internal_review",
  "submitted",
  "approved",
  "approved_with_conditions",
  "rejected",
  "resubmitted",
  "expired",
  "cancelled",
]);
export type PermitStatus = (typeof permitStatus.enumValues)[number];

export const permits = pgTable(
  "permits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    permitType: permitType("permit_type").notNull(),
    status: permitStatus("status").notNull().default("required_not_started"),
    rationale: text("rationale"),
    triggeringScopeItems: jsonb("triggering_scope_items").notNull().default(sql`'[]'::jsonb`),
    leadTimeDays: integer("lead_time_days"),
    formTemplateId: uuid("form_template_id"),
    formData: jsonb("form_data").notNull().default(sql`'{"values":{},"autofilled":{}}'::jsonb`),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedByUserId: uuid("submitted_by_user_id"),
    submissionReference: text("submission_reference"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    expiryDate: date("expiry_date"),
    decisionNotes: text("decision_notes"),
    conditions: text("conditions"),
    createdByUserId: uuid("created_by_user_id"),
    ...timestamps,
  },
  (t) => [
    index("permits_status_idx").on(t.firmId, t.status),
    index("permits_project_idx").on(t.firmId, t.projectId),
  ]
);

export const permitRequirements = pgTable(
  "permit_requirements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").references(() => firms.id, { onDelete: "cascade" }),
    propertyType: text("property_type").notNull(),
    permitType: permitType("permit_type").notNull(),
    scopeKeywords: text("scope_keywords").array().notNull().default(sql`ARRAY[]::text[]`),
    rationale: text("rationale").notNull(),
    leadTimeDays: integer("lead_time_days").notNull().default(14),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("permit_requirements_lookup_idx").on(t.propertyType, t.permitType, t.isActive)]
);

export const permitFormTemplates = pgTable(
  "permit_form_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    permitType: permitType("permit_type").notNull(),
    version: text("version").notNull().default("v1"),
    fieldDefinitions: jsonb("field_definitions").notNull().default(sql`'[]'::jsonb`),
    markdownTemplate: text("markdown_template").notNull().default(""),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  }
);

export const permitEvents = pgTable(
  "permit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    permitId: uuid("permit_id").notNull(),
    eventType: text("event_type").notNull(),
    actorUserId: uuid("actor_user_id"),
    payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("permit_events_permit_idx").on(t.firmId, t.permitId, t.occurredAt)]
);

// ─── 0018_property_classification: property_attribute_rules ────────────
export const propertyAttributeRules = pgTable(
  "property_attribute_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").references(() => firms.id, { onDelete: "cascade" }),
    propertyCategory: propertyCategory("property_category").notNull(),
    hdbSubtype: hdbSubtype("hdb_subtype"),
    hdbRoomType: hdbRoomType("hdb_room_type"),
    triggersPermitType: permitType("triggers_permit_type"),
    requiresMcstApproval: boolean("requires_mcst_approval").notNull().default(false),
    requiresUraApproval: boolean("requires_ura_approval").notNull().default(false),
    typicalFloorAreaMin: integer("typical_floor_area_min"),
    typicalFloorAreaMax: integer("typical_floor_area_max"),
    structuralChangeLeadTimeDays: integer("structural_change_lead_time_days"),
    notes: text("notes"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("property_attribute_rules_lookup_idx").on(
      t.propertyCategory, t.hdbSubtype, t.hdbRoomType, t.active,
    ),
  ],
);

// ─── 0019_subcontractors (slice 3E) ────────────────────────────────────

export const trade = pgEnum("trade", [
  "carpentry", "tiling", "painting", "electrical", "plumbing",
  "ceiling_partition", "glasswork", "aircon_mep", "general", "specialist",
]);
export type Trade = (typeof trade.enumValues)[number];

export const subcontractorStatus = pgEnum("subcontractor_status", [
  "active", "inactive", "blacklisted", "pending_review",
]);
export type SubcontractorStatus = (typeof subcontractorStatus.enumValues)[number];

export const subcontractorEngagementStatus = pgEnum("subcontractor_engagement_status", [
  "proposed", "engaged", "completed", "cancelled",
]);
export type SubcontractorEngagementStatus = (typeof subcontractorEngagementStatus.enumValues)[number];

export const workerStatus = pgEnum("worker_status", ["active", "on_leave", "terminated"]);
export type WorkerStatus = (typeof workerStatus.enumValues)[number];

// ─── 0020_casetrust_mom_safety enums (declared early so worker table refs them) ──
export const workPermitType = pgEnum("work_permit_type", [
  "citizen", "pr", "s_pass", "work_permit",
  "employment_pass", "not_applicable", "other",
]);
export type WorkPermitType = (typeof workPermitType.enumValues)[number];

export const workPermitStatus = pgEnum("work_permit_status", [
  "valid", "expiring_soon", "expired",
  "pending_renewal", "cancelled", "not_applicable",
]);
export type WorkPermitStatus = (typeof workPermitStatus.enumValues)[number];

export const subcontractors = pgTable(
  "subcontractors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    companyName: text("company_name"),
    trades: trade("trades").array().notNull().default(sql`ARRAY[]::trade[]`),
    status: subcontractorStatus("status").notNull().default("active"),
    preferred: boolean("preferred").notNull().default(false),
    contactName: text("contact_name"),
    contactPhone: text("contact_phone"),
    contactEmail: text("contact_email"),
    uen: text("uen"),
    notes: text("notes"),
    linkedVendorId: uuid("linked_vendor_id"),
    blacklistReason: text("blacklist_reason"),
    blacklistedAt: timestamp("blacklisted_at", { withTimezone: true }),
    blacklistedByUserId: uuid("blacklisted_by_user_id"),
    createdByUserId: uuid("created_by_user_id"),
    // 0020 — BizSAFE
    bizsafeLevel: text("bizsafe_level"),
    bizsafeExpiryDate: date("bizsafe_expiry_date"),
    ...timestamps,
  },
  (t) => [
    index("subcontractors_firm_idx").on(t.firmId),
    index("subcontractors_status_idx").on(t.firmId, t.status),
  ]
);

export const subcontractorWorkers = pgTable(
  "subcontractor_workers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    subcontractorId: uuid("subcontractor_id").notNull(),
    name: text("name").notNull(),
    role: text("role"),
    phone: text("phone"),
    nricLast4: text("nric_last4"),
    trade: trade("trade"),
    status: workerStatus("status").notNull().default("active"),
    hiredAt: date("hired_at"),
    terminatedAt: date("terminated_at"),
    notes: text("notes"),
    // 0020 — MOM work permit + identity fields
    nationality: text("nationality"),
    nricOrFinMasked: text("nric_or_fin_masked"),
    passportNumberMasked: text("passport_number_masked"),
    workPermitType: workPermitType("work_permit_type").notNull().default("not_applicable"),
    workPermitNumber: text("work_permit_number"),
    workPermitExpiryDate: date("work_permit_expiry_date"),
    workPermitStatus: workPermitStatus("work_permit_status").notNull().default("not_applicable"),
    basicSalaryCents: bigint("basic_salary_cents", { mode: "number" }),
    ...timestamps,
  },
  (t) => [index("scw_sub_idx").on(t.firmId, t.subcontractorId, t.status)]
);

export const subcontractorRateCards = pgTable(
  "subcontractor_rate_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    subcontractorId: uuid("subcontractor_id").notNull(),
    trade: trade("trade").notNull(),
    unit: text("unit").notNull(),
    rateCents: integer("rate_cents").notNull(),
    currency: text("currency").notNull().default("SGD"),
    effectiveFrom: date("effective_from").notNull().defaultNow(),
    effectiveTo: date("effective_to"),
    supersededById: uuid("superseded_by_id"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [index("scrc_sub_trade_eff_idx").on(t.firmId, t.subcontractorId, t.trade, t.effectiveFrom)]
);

export const subcontractorProjectAssignments = pgTable(
  "subcontractor_project_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    subcontractorId: uuid("subcontractor_id").notNull(),
    projectId: uuid("project_id").notNull(),
    trade: trade("trade").notNull(),
    status: subcontractorEngagementStatus("status").notNull().default("proposed"),
    scopeSummary: text("scope_summary"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    agreedRateCents: integer("agreed_rate_cents"),
    agreedUnit: text("agreed_unit"),
    rateCardId: uuid("rate_card_id"),
    proposedByUserId: uuid("proposed_by_user_id"),
    approvedByUserId: uuid("approved_by_user_id"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [
    index("scpa_sub_idx").on(t.firmId, t.subcontractorId, t.status),
    index("scpa_project_idx").on(t.firmId, t.projectId, t.status),
  ]
);

export const subcontractorAvailability = pgTable(
  "subcontractor_availability",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    subcontractorId: uuid("subcontractor_id").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    kind: text("kind").notNull().default("available"),
    linkedAssignmentId: uuid("linked_assignment_id"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [index("sca_sub_dates_idx").on(t.firmId, t.subcontractorId, t.startDate, t.endDate)]
);

export const subcontractorComplianceDocs = pgTable(
  "subcontractor_compliance_docs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    subcontractorId: uuid("subcontractor_id").notNull(),
    docType: text("doc_type").notNull(),
    reference: text("reference"),
    issuer: text("issuer"),
    issuedOn: date("issued_on"),
    expiresOn: date("expires_on"),
    status: text("status").notNull().default("valid"),
    documentId: uuid("document_id"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [index("sccd_sub_idx").on(t.firmId, t.subcontractorId)]
);

export const subcontractorMetrics = pgTable(
  "subcontractor_metrics",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    subcontractorId: uuid("subcontractor_id").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
    totalAssignments: integer("total_assignments").notNull().default(0),
    activeAssignments: integer("active_assignments").notNull().default(0),
    completedAssignments: integer("completed_assignments").notNull().default(0),
    cancelledAssignments: integer("cancelled_assignments").notNull().default(0),
    onTimeRateBps: integer("on_time_rate_bps"),
    avgRatingBps: integer("avg_rating_bps"),
    disputeRateBps: integer("dispute_rate_bps"),
    complianceCurrencyBps: integer("compliance_currency_bps"),
    reliabilityScoreBps: integer("reliability_score_bps"),
    lastAssignmentAt: timestamp("last_assignment_at", { withTimezone: true }),
  },
  (t) => [index("scm_firm_idx").on(t.firmId)]
);

export const subcontractorRatings = pgTable(
  "subcontractor_ratings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    subcontractorId: uuid("subcontractor_id").notNull(),
    assignmentId: uuid("assignment_id").notNull(),
    ratedByUserId: uuid("rated_by_user_id"),
    rating: integer("rating").notNull(),
    onTime: boolean("on_time"),
    quality: integer("quality"),
    communication: integer("communication"),
    disputeFlagged: boolean("dispute_flagged").notNull().default(false),
    comments: text("comments"),
    ...timestamps,
  },
  (t) => [index("scr_sub_idx").on(t.firmId, t.subcontractorId)]
);

// ─── 0015_roles_permissions_approvals ────────────────────────────────

export const approvals = pgTable(
  "approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    requestedByUserId: uuid("requested_by_user_id").notNull(),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    reviewerUserId: uuid("reviewer_user_id"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    status: text("status").notNull().default("pending"),
    rejectionReason: text("rejection_reason"),
    approvalContext: jsonb("approval_context").notNull().default(sql`'{}'::jsonb`),
    ...timestamps,
  },
  (t) => [
    index("approvals_queue_idx").on(t.firmId, t.status, t.requestedAt),
    index("approvals_reviewer_idx").on(t.firmId, t.reviewerUserId, t.status),
    index("approvals_requester_idx").on(t.firmId, t.requestedByUserId, t.status),
    index("approvals_entity_idx").on(t.firmId, t.entityType, t.entityId),
  ]
);

export const contractorProjectAccess = pgTable(
  "contractor_project_access",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    contractorUserId: uuid("contractor_user_id").notNull(),
    projectId: uuid("project_id").notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    grantedByUserId: uuid("granted_by_user_id").notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    canUploadLogs: boolean("can_upload_logs").notNull().default(true),
    canViewBudget: boolean("can_view_budget").notNull().default(false),
  },
  (t) => [
    index("cpa_project_idx").on(t.firmId, t.projectId),
    index("cpa_contractor_idx").on(t.firmId, t.contractorUserId),
  ]
);

// ─── 0013_polymorphic_foundation ──────────────────────────────────────────

/**
 * Polymorphic entity types — the set of firm-scoped entities that can have
 * notes / tasks / tags attached. Kept in sync with the CHECK constraints in
 * the migration. `project_milestone` is in notes + tasks but NOT tags
 * (tags are coarser than milestones).
 */
export const POLY_ENTITY_TYPES = [
  "lead", "client", "project", "quote", "contract", "invoice", "vendor",
  "purchase_order", "goods_received_note", "supplier_invoice", "payment_run",
  "document", "comms_message", "variation", "project_milestone",
] as const;
export type PolyEntityType = (typeof POLY_ENTITY_TYPES)[number];

export const TAG_ENTITY_TYPES = POLY_ENTITY_TYPES.filter((t) => t !== "project_milestone") as readonly Exclude<PolyEntityType, "project_milestone">[];
export type TagEntityType = (typeof TAG_ENTITY_TYPES)[number];

export const TAG_COLORS = ["emerald", "gold", "red", "amber", "blue", "purple", "gray", "pink"] as const;
export type TagColor = (typeof TAG_COLORS)[number];

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    authorUserId: uuid("author_user_id"),
    body: text("body").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    visibility: text("visibility").notNull().default("internal"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedByUserId: uuid("deleted_by_user_id"),
    ...timestamps,
  },
  (t) => [
    index("notes_entity_idx").on(t.firmId, t.entityType, t.entityId, t.pinned, t.createdAt),
    index("notes_author_idx").on(t.firmId, t.authorUserId, t.createdAt),
  ]
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    title: text("title").notNull(),
    description: text("description"),
    assigneeUserId: uuid("assignee_user_id"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    dueDate: date("due_date"),
    priority: text("priority").notNull().default("medium"),
    status: text("status").notNull().default("pending"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedByUserId: uuid("completed_by_user_id"),
    ...timestamps,
  },
  (t) => [
    index("tasks_inbox_idx").on(t.firmId, t.assigneeUserId, t.status, t.dueDate),
    index("tasks_entity_idx").on(t.firmId, t.entityType, t.entityId, t.status),
    index("tasks_overdue_idx").on(t.firmId, t.status, t.dueDate),
  ]
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("emerald"),
    description: text("description"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    ...timestamps,
  },
  (t) => [index("tags_firm_idx").on(t.firmId)]
);

// ─── 0014_metrics_linking_daily_logs ───────────────────────────────────

export const vendorMetrics = pgTable(
  "vendor_metrics",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    vendorId: uuid("vendor_id").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
    totalPoCount: integer("total_po_count").notNull().default(0),
    totalSpendCents: bigint("total_spend_cents", { mode: "number" }).notNull().default(0),
    ytdSpendCents: bigint("ytd_spend_cents", { mode: "number" }).notNull().default(0),
    activePoCount: integer("active_po_count").notNull().default(0),
    avgDeliveryDays: text("avg_delivery_days"), // stored as text to avoid drift
    onTimeRateBps: integer("on_time_rate_bps"),
    damageRateBps: integer("damage_rate_bps"),
    avgInvoicePaymentDays: text("avg_invoice_payment_days"),
    lastOrderAt: timestamp("last_order_at", { withTimezone: true }),
    lastInvoiceAt: timestamp("last_invoice_at", { withTimezone: true }),
    reliabilityScoreBps: integer("reliability_score_bps"),
  },
  (t) => [index("vendor_metrics_firm_idx").on(t.firmId, t.vendorId)]
);

export const clientMetrics = pgTable(
  "client_metrics",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
    lifetimeValueCents: bigint("lifetime_value_cents", { mode: "number" }).notNull().default(0),
    activeProjectCount: integer("active_project_count").notNull().default(0),
    totalProjectCount: integer("total_project_count").notNull().default(0),
    totalQuoteCount: integer("total_quote_count").notNull().default(0),
    daysSinceLastInteraction: integer("days_since_last_interaction"),
    avgPaymentDaysLate: text("avg_payment_days_late"),
    upsellCandidate: boolean("upsell_candidate").notNull().default(false),
    inDefectPeriodCount: integer("in_defect_period_count").notNull().default(0),
    referralCount: integer("referral_count").notNull().default(0),
  },
  (t) => [index("client_metrics_firm_idx").on(t.firmId, t.clientId)]
);

export const projectMetrics = pgTable(
  "project_metrics",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
    budgetUsedCents: bigint("budget_used_cents", { mode: "number" }).notNull().default(0),
    budgetUsedPctBps: integer("budget_used_pct_bps"),
    scheduleHealthDays: integer("schedule_health_days"),
    avgPhaseDays: text("avg_phase_days"),
    openMilestones: integer("open_milestones").notNull().default(0),
    overdueMilestones: integer("overdue_milestones").notNull().default(0),
    outstandingApprovals: integer("outstanding_approvals").notNull().default(0),
    totalDocuments: integer("total_documents").notNull().default(0),
    totalComms: integer("total_comms").notNull().default(0),
  },
  (t) => [index("project_metrics_firm_idx").on(t.firmId, t.projectId)]
);

export const designerMetrics = pgTable(
  "designer_metrics",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
    activeProjectCount: integer("active_project_count").notNull().default(0),
    quoteCount30d: integer("quote_count_30d").notNull().default(0),
    quoteWinRateBps: integer("quote_win_rate_bps"),
    avgQuotedMarginBps: integer("avg_quoted_margin_bps"),
    avgLeadToQuoteDays: text("avg_lead_to_quote_days"),
    revenueAttributableCents: bigint("revenue_attributable_cents", { mode: "number" }).notNull().default(0),
  },
  (t) => [index("designer_metrics_firm_idx").on(t.firmId, t.userId)]
);

export const projectDailyLogs = pgTable(
  "project_daily_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    logDate: date("log_date").notNull(),
    authorUserId: uuid("author_user_id"),
    weather: text("weather"),
    workersOnSite: integer("workers_on_site"),
    tradesPresent: text("trades_present").array().notNull().default(sql`ARRAY[]::text[]`),
    workDescription: text("work_description").notNull(),
    issues: text("issues"),
    photos: jsonb("photos").notNull().default(sql`'[]'::jsonb`),
    hoursWorked: text("hours_worked"),
    ...timestamps,
  },
  (t) => [
    index("project_daily_logs_project_date_idx").on(t.firmId, t.projectId, t.logDate),
  ]
);

export const entityTags = pgTable(
  "entity_tags",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    taggedByUserId: uuid("tagged_by_user_id"),
    taggedAt: timestamp("tagged_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("entity_tags_entity_idx").on(t.firmId, t.entityType, t.entityId),
    index("entity_tags_tag_idx").on(t.firmId, t.tagId),
  ]
);


// ─── 0020_casetrust_mom_safety ─────────────────────────────────────────

export const disputeStatus = pgEnum("dispute_status", [
  "raised", "under_review", "response_drafted",
  "resolved_amicable", "escalated_to_casetrust", "closed",
]);
export type DisputeStatus = (typeof disputeStatus.enumValues)[number];

export const disputeCategory = pgEnum("dispute_category", [
  "workmanship_quality", "delay", "payment", "scope_change",
  "material_substitution", "safety", "other",
]);
export type DisputeCategory = (typeof disputeCategory.enumValues)[number];

export const depositProtectionStatus = pgEnum("deposit_protection_status", [
  "not_applicable", "held_in_escrow", "partially_released",
  "fully_released", "disputed", "forfeited",
]);
export type DepositProtectionStatus = (typeof depositProtectionStatus.enumValues)[number];

export const incidentSeverity = pgEnum("incident_severity", [
  "near_miss", "first_aid", "minor", "reportable", "major",
]);
export type IncidentSeverity = (typeof incidentSeverity.enumValues)[number];

export const incidentStatus = pgEnum("incident_status", [
  "reported", "under_investigation", "mom_submitted", "closed", "pending_action",
]);
export type IncidentStatus = (typeof incidentStatus.enumValues)[number];

export const casetrustDisputes = pgTable(
  "casetrust_disputes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    clientId: uuid("client_id").notNull(),
    category: disputeCategory("category").notNull().default("other"),
    status: disputeStatus("status").notNull().default("raised"),
    title: text("title").notNull(),
    description: text("description").notNull(),
    raisedAt: timestamp("raised_at", { withTimezone: true }).notNull().defaultNow(),
    raisedByUserId: uuid("raised_by_user_id"),
    raisedByParty: text("raised_by_party").notNull().default("firm"),
    assignedToUserId: uuid("assigned_to_user_id"),
    responseDraft: text("response_draft"),
    responseSentAt: timestamp("response_sent_at", { withTimezone: true }),
    responseSentByUserId: uuid("response_sent_by_user_id"),
    resolutionSummary: text("resolution_summary"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    escalatedAt: timestamp("escalated_at", { withTimezone: true }),
    escalationReference: text("escalation_reference"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    amountInDisputeCents: bigint("amount_in_dispute_cents", { mode: "number" }),
    ...timestamps,
  },
  (t) => [
    index("cd_firm_status_raised_idx").on(t.firmId, t.status, t.raisedAt),
    index("cd_firm_project_status_idx").on(t.firmId, t.projectId, t.status),
  ]
);

export const disputeEvents = pgTable(
  "dispute_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    disputeId: uuid("dispute_id").notNull(),
    eventType: text("event_type").notNull(),
    fromStatus: disputeStatus("from_status"),
    toStatus: disputeStatus("to_status"),
    payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
    actorUserId: uuid("actor_user_id"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("de_dispute_idx").on(t.firmId, t.disputeId, t.occurredAt)]
);

export const depositProtections = pgTable(
  "deposit_protections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    protectionStatus: depositProtectionStatus("protection_status").notNull().default("not_applicable"),
    totalDepositCents: bigint("total_deposit_cents", { mode: "number" }).notNull().default(0),
    releasedCents: bigint("released_cents", { mode: "number" }).notNull().default(0),
    forfeitedCents: bigint("forfeited_cents", { mode: "number" }).notNull().default(0),
    escrowProvider: text("escrow_provider"),
    escrowReference: text("escrow_reference"),
    forfeitureReason: text("forfeiture_reason"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [index("dp_firm_idx").on(t.firmId, t.protectionStatus)]
);

export const depositReleaseMilestones = pgTable(
  "deposit_release_milestones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    depositProtectionId: uuid("deposit_protection_id").notNull(),
    milestoneId: uuid("milestone_id").notNull(),
    releasePctBps: integer("release_pct_bps").notNull(),
    releaseAmountCents: bigint("release_amount_cents", { mode: "number" }).notNull().default(0),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    releasedByUserId: uuid("released_by_user_id"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [index("drm_dp_idx").on(t.firmId, t.depositProtectionId)]
);

export const workplaceIncidents = pgTable(
  "workplace_incidents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    reportedAt: timestamp("reported_at", { withTimezone: true }).notNull().defaultNow(),
    reportedByUserId: uuid("reported_by_user_id"),
    severity: incidentSeverity("severity").notNull().default("minor"),
    status: incidentStatus("status").notNull().default("reported"),
    title: text("title").notNull(),
    description: text("description").notNull(),
    locationAtSite: text("location_at_site"),
    injuredPartyName: text("injured_party_name"),
    injuredPartyRole: text("injured_party_role"),
    injuredPartySubcontractorId: uuid("injured_party_subcontractor_id"),
    immediateActionTaken: text("immediate_action_taken"),
    rootCauseAnalysis: text("root_cause_analysis"),
    correctiveActions: text("corrective_actions"),
    momForm1aRequired: boolean("mom_form_1a_required").notNull().default(false),
    momForm1aSubmittedAt: timestamp("mom_form_1a_submitted_at", { withTimezone: true }),
    momForm1aReference: text("mom_form_1a_reference"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedByUserId: uuid("closed_by_user_id"),
    ...timestamps,
  },
  (t) => [
    index("wi_firm_status_idx").on(t.firmId, t.status, t.occurredAt),
    index("wi_firm_project_idx").on(t.firmId, t.projectId, t.occurredAt),
  ]
);

export const incidentAttachments = pgTable(
  "incident_attachments",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    incidentId: uuid("incident_id").notNull(),
    documentId: uuid("document_id").notNull(),
    attachedAt: timestamp("attached_at", { withTimezone: true }).notNull().defaultNow(),
    attachedByUserId: uuid("attached_by_user_id"),
    caption: text("caption"),
  },
  (t) => [index("ia_firm_idx").on(t.firmId, t.incidentId)]
);

// ─── 0021_financial_intelligence ──────────────────────────────────────

export const projectFinancialMetrics = pgTable(
  "project_financial_metrics",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
    quotedRevenueCents: bigint("quoted_revenue_cents", { mode: "number" }).notNull().default(0),
    actualRevenueCents: bigint("actual_revenue_cents", { mode: "number" }).notNull().default(0),
    quotedCostCents: bigint("quoted_cost_cents", { mode: "number" }).notNull().default(0),
    actualCostCents: bigint("actual_cost_cents", { mode: "number" }).notNull().default(0),
    quotedMarginCents: bigint("quoted_margin_cents", { mode: "number" }).notNull().default(0),
    actualMarginCents: bigint("actual_margin_cents", { mode: "number" }).notNull().default(0),
    marginVarianceCents: bigint("margin_variance_cents", { mode: "number" }).notNull().default(0),
    marginVariancePctBps: integer("margin_variance_pct_bps"),
    materialsQuotedCents: bigint("materials_quoted_cents", { mode: "number" }).notNull().default(0),
    materialsActualCents: bigint("materials_actual_cents", { mode: "number" }).notNull().default(0),
    laborQuotedCents: bigint("labor_quoted_cents", { mode: "number" }).notNull().default(0),
    laborActualCents: bigint("labor_actual_cents", { mode: "number" }).notNull().default(0),
    subcontractorCommittedCents: bigint("subcontractor_committed_cents", { mode: "number" }).notNull().default(0),
    subcontractorInvoicedCents: bigint("subcontractor_invoiced_cents", { mode: "number" }).notNull().default(0),
    supplierInvoicedCents: bigint("supplier_invoiced_cents", { mode: "number" }).notNull().default(0),
    supplierPaidCents: bigint("supplier_paid_cents", { mode: "number" }).notNull().default(0),
    arOutstandingCents: bigint("ar_outstanding_cents", { mode: "number" }).notNull().default(0),
    arOverdueCents: bigint("ar_overdue_cents", { mode: "number" }).notNull().default(0),
    phaseBurnData: jsonb("phase_burn_data").notNull().default(sql`'{}'::jsonb`),
    lastInvoiceAt: timestamp("last_invoice_at", { withTimezone: true }),
    lastPaymentAt: timestamp("last_payment_at", { withTimezone: true }),
  },
  (t) => [index("pfm_firm_idx").on(t.firmId)]
);

export const cashflowForecasts = pgTable(
  "cashflow_forecasts",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    forecastDate: date("forecast_date").notNull(),
    horizonDays: integer("horizon_days").notNull().default(90),
    forecastData: jsonb("forecast_data").notNull().default(sql`'{}'::jsonb`),
    assumptions: jsonb("assumptions").notNull().default(sql`'{}'::jsonb`),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cf_firm_idx").on(t.firmId)]
);

export const vendorConcentration = pgTable(
  "vendor_concentration",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    vendorId: uuid("vendor_id").notNull(),
    ytdSpendCents: bigint("ytd_spend_cents", { mode: "number" }).notNull().default(0),
    ytdSpendPctBps: integer("ytd_spend_pct_bps").notNull().default(0),
    isConcentrationRisk: boolean("is_concentration_risk").notNull().default(false),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("vc_firm_idx").on(t.firmId, t.isConcentrationRisk)]
);

export const subcontractorConcentration = pgTable(
  "subcontractor_concentration",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    subcontractorId: uuid("subcontractor_id").notNull(),
    ytdSpendCents: bigint("ytd_spend_cents", { mode: "number" }).notNull().default(0),
    ytdSpendPctBps: integer("ytd_spend_pct_bps").notNull().default(0),
    isConcentrationRisk: boolean("is_concentration_risk").notNull().default(false),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sc_firm_idx").on(t.firmId, t.isConcentrationRisk)]
);

export const arAgingPerClient = pgTable(
  "ar_aging_per_client",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    bucket0_30Cents: bigint("bucket_0_30_cents", { mode: "number" }).notNull().default(0),
    bucket31_60Cents: bigint("bucket_31_60_cents", { mode: "number" }).notNull().default(0),
    bucket61_90Cents: bigint("bucket_61_90_cents", { mode: "number" }).notNull().default(0),
    bucket90PlusCents: bigint("bucket_90_plus_cents", { mode: "number" }).notNull().default(0),
    totalOutstandingCents: bigint("total_outstanding_cents", { mode: "number" }).notNull().default(0),
    weightedDaysOverdueX100: bigint("weighted_days_overdue_x100", { mode: "number" }).notNull().default(0),
    repeatLatePayer: boolean("repeat_late_payer").notNull().default(false),
    lastPaymentAt: timestamp("last_payment_at", { withTimezone: true }),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("arac_firm_idx").on(t.firmId)]
);

// ─── 0023_client_lifecycle (slice 3H-A) ────────────────────────────────

export const clientTouchpoints = pgTable(
  "client_touchpoints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    projectId: uuid("project_id"),
    touchpointType: touchpointType("touchpoint_type").notNull().default("check_in"),
    status: touchpointStatus("status").notNull().default("scheduled"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    assignedToUserId: uuid("assigned_to_user_id"),
    linkedCommsId: uuid("linked_comms_id"),
    title: text("title").notNull(),
    notes: text("notes"),
    skipReason: text("skip_reason"),
    createdByUserId: uuid("created_by_user_id"),
    ...timestamps,
  },
  (t) => [
    index("client_touchpoints_due_idx").on(t.firmId, t.status, t.dueAt),
    index("client_touchpoints_client_idx").on(t.firmId, t.clientId, t.dueAt),
    index("client_touchpoints_assignee_idx").on(t.firmId, t.assignedToUserId, t.status),
  ]
);

export const dlpRecords = pgTable(
  "dlp_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    clientId: uuid("client_id").notNull(),
    status: dlpStatus("status").notNull().default("active"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    durationMonths: integer("duration_months").notNull().default(12),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedByUserId: uuid("closed_by_user_id"),
    closureSummary: text("closure_summary"),
    extensionReason: text("extension_reason"),
    waiverReason: text("waiver_reason"),
    ...timestamps,
  },
  (t) => [index("dlp_records_status_idx").on(t.firmId, t.status, t.endDate)]
);

export const defects = pgTable(
  "defects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    dlpId: uuid("dlp_id"),
    status: defectStatus("status").notNull().default("reported"),
    severity: defectSeverity("severity").notNull().default("minor"),
    title: text("title").notNull(),
    description: text("description").notNull(),
    location: text("location"),
    raisedByUserId: uuid("raised_by_user_id"),
    raisedByParty: text("raised_by_party").notNull().default("firm"),
    raisedAt: timestamp("raised_at", { withTimezone: true }).notNull().defaultNow(),
    assignedSubcontractorId: uuid("assigned_subcontractor_id"),
    assignedUserId: uuid("assigned_user_id"),
    scheduledFixDate: date("scheduled_fix_date"),
    fixedAt: timestamp("fixed_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedByUserId: uuid("closed_by_user_id"),
    fixSummary: text("fix_summary"),
    fixCostCents: bigint("fix_cost_cents", { mode: "number" }),
    ...timestamps,
  },
  (t) => [
    index("defects_project_idx").on(t.firmId, t.projectId, t.status),
    index("defects_dlp_idx").on(t.firmId, t.dlpId, t.status),
    index("defects_status_idx").on(t.firmId, t.status, t.raisedAt),
  ]
);

export const defectAttachments = pgTable(
  "defect_attachments",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    defectId: uuid("defect_id").notNull(),
    documentId: uuid("document_id").notNull(),
    attachedAt: timestamp("attached_at", { withTimezone: true }).notNull().defaultNow(),
    attachedByUserId: uuid("attached_by_user_id"),
    caption: text("caption"),
  },
  (t) => [index("defect_attachments_defect_idx").on(t.firmId, t.defectId)]
);

export const maintenanceContracts = pgTable(
  "maintenance_contracts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    projectId: uuid("project_id"),
    status: maintenanceContractStatus("status").notNull().default("draft"),
    serviceType: maintenanceServiceType("service_type").notNull().default("general"),
    frequency: maintenanceFrequency("frequency").notNull().default("annual"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    annualValueCents: bigint("annual_value_cents", { mode: "number" }).notNull().default(0),
    visitValueCents: bigint("visit_value_cents", { mode: "number" }).notNull().default(0),
    notes: text("notes"),
    parentContractId: uuid("parent_contract_id"),
    createdByUserId: uuid("created_by_user_id"),
    ...timestamps,
  },
  (t) => [
    index("maintenance_contracts_client_idx").on(t.firmId, t.clientId, t.status),
    index("maintenance_contracts_status_idx").on(t.firmId, t.status, t.endDate),
  ]
);

export const maintenanceVisits = pgTable(
  "maintenance_visits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    contractId: uuid("contract_id").notNull(),
    scheduledDate: date("scheduled_date").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedByUserId: uuid("completed_by_user_id"),
    subcontractorId: uuid("subcontractor_id"),
    visitStatus: text("visit_status").notNull().default("scheduled"),
    notes: text("notes"),
    invoiceId: uuid("invoice_id"),
    ...timestamps,
  },
  (t) => [
    index("maintenance_visits_contract_idx").on(t.firmId, t.contractId, t.scheduledDate),
    index("maintenance_visits_schedule_idx").on(t.firmId, t.visitStatus, t.scheduledDate),
  ]
);

export const upsellOpportunities = pgTable(
  "upsell_opportunities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    status: upsellStatus("status").notNull().default("identified"),
    source: text("source").notNull().default("manual"),
    title: text("title").notNull(),
    description: text("description"),
    estimatedValueCents: bigint("estimated_value_cents", { mode: "number" }),
    finalRevenueCents: bigint("final_revenue_cents", { mode: "number" }),
    lossReason: text("loss_reason"),
    assignedToUserId: uuid("assigned_to_user_id"),
    linkedLeadId: uuid("linked_lead_id"),
    createdByUserId: uuid("created_by_user_id"),
    identifiedAt: timestamp("identified_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("upsell_opportunities_status_idx").on(t.firmId, t.status, t.identifiedAt),
    index("upsell_opportunities_client_idx").on(t.firmId, t.clientId),
  ]
);

export const referralCredits = pgTable(
  "referral_credits",
  {
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    introducingClientId: uuid("introducing_client_id").notNull(),
    referredClientId: uuid("referred_client_id").notNull(),
    attributedUserId: uuid("attributed_user_id"),
    referredProjectCount: integer("referred_project_count").notNull().default(0),
    referredLifetimeValueCents: bigint("referred_lifetime_value_cents", { mode: "number" }).notNull().default(0),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("referral_credits_introducer_idx").on(t.firmId, t.introducingClientId)]
);

// ─── Enum type-alias exports (gap-hunt slice 2) ──────────────────────
// Mirrors the pattern used by other enums (e.g. UserRole, PermitStatus).
// These were previously inline-typed at use sites; centralizing here.
export type InvoiceStatus          = (typeof invoiceStatus.enumValues)[number];
export type InvoiceType            = (typeof invoiceType.enumValues)[number];
export type LeadStatus             = (typeof leadStatus.enumValues)[number];
export type LeadSource             = (typeof leadSource.enumValues)[number];
export type ProjectStatus          = (typeof projectStatus.enumValues)[number];
export type QuoteStatus            = (typeof quoteStatus.enumValues)[number];
export type QuoteKind              = (typeof quoteKind.enumValues)[number];
export type PoStatus               = (typeof poStatus.enumValues)[number];
export type GrnCondition           = (typeof grnCondition.enumValues)[number];
export type SupplierInvoiceStatus  = (typeof supplierInvoiceStatus.enumValues)[number];
export type PaymentRunStatus       = (typeof paymentRunStatus.enumValues)[number];
export type PaymentRunItemStatus   = (typeof paymentRunItemStatus.enumValues)[number];
export type LaborUnit              = (typeof laborUnit.enumValues)[number];
export type MemorySourceType       = (typeof memorySourceType.enumValues)[number];
export type PortalEventType        = (typeof portalEventType.enumValues)[number];
export type ProjectPhase           = (typeof projectPhase.enumValues)[number];
export type MilestoneStatus        = (typeof milestoneStatus.enumValues)[number];
export type MilestoneType          = (typeof milestoneType.enumValues)[number];
export type PropertyType           = (typeof propertyType.enumValues)[number];
export type DocSourceChannel       = (typeof docSourceChannel.enumValues)[number];
export type DocRoutingStatus       = (typeof docRoutingStatus.enumValues)[number];
export type IngestionChannelType   = (typeof ingestionChannelType.enumValues)[number];
export type IntegrationProvider    = (typeof integrationProvider.enumValues)[number];
export type IntegrationStatus      = (typeof integrationStatus.enumValues)[number];
export type SyncRunStatus          = (typeof syncRunStatus.enumValues)[number];
export type MetricPeriodType       = (typeof metricPeriodType.enumValues)[number];
