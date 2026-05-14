import "dotenv/config";
import postgres from "postgres";

/**
 * Deterministic UUIDs. Referenced by tests/rls/isolation.test.ts.
 * Keep in sync with tests/rls/fixtures.ts.
 */
export const FIRM_A = "11111111-1111-1111-1111-111111111111";
export const FIRM_B = "22222222-2222-2222-2222-222222222222";

const url = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}
const client = postgres(url, { max: 1, prepare: false });

/**
 * Seed firms with intentionally overlapping shapes — same SKU codes, same
 * client names — so an RLS leak would produce visible cross-contamination.
 */
async function seedFirm(opts: {
  firmId: string;
  firmName: string;
  slug: string;
  uen: string;
  designerEmail: string;
  clientName: string;
  budgetMinCents: number;
  budgetMaxCents: number;
  invoicePrefix: string;
  depositPctBps: number;
  casetrustRegistered: boolean;
  casetrustNumber: string | null;
}) {
  await client.begin(async (tx) => {
    await tx`SELECT set_config('app.firm_id', ${opts.firmId}, true)`;

    await tx`
      INSERT INTO firms (id, name, slug, uen, casetrust_number, casetrust_registered,
                         gst_registered, invoice_number_prefix, default_deposit_pct_bps)
      VALUES (${opts.firmId}, ${opts.firmName}, ${opts.slug}, ${opts.uen},
              ${opts.casetrustNumber}, ${opts.casetrustRegistered},
              true, ${opts.invoicePrefix}, ${opts.depositPctBps})
    `;

    const [designer] = await tx<{ id: string }[]>`
      INSERT INTO users (firm_id, email, name, role)
      VALUES (${opts.firmId}, ${opts.designerEmail}, 'Demo Designer', 'designer')
      RETURNING id
    `;

    // Additional role-coverage users (slice 3B). Emails prefixed with the
    // firm slug so they're unique across firms.
    const slug = opts.slug;
    // Slice multi-role-audit (DR-C1): seed a draftsperson user per firm
    // so the role can actually be exercised end-to-end.
    await tx`
      INSERT INTO users (firm_id, email, name, role) VALUES
        (${opts.firmId}, ${`owner@${slug}.local`},        ${`${opts.firmName} Owner`},     'owner'),
        (${opts.firmId}, ${`senior@${slug}.local`},       'Senior Designer',               'senior_designer'),
        (${opts.firmId}, ${`admin@${slug}.local`},        'Admin Assistant',               'admin'),
        (${opts.firmId}, ${`draftsperson@${slug}.local`}, 'Demo Draftsperson',             'draftsperson'),
        (${opts.firmId}, ${`supervisor@${slug}.local`},   'Site Supervisor',               'site_supervisor'),
        (${opts.firmId}, ${`contractor@${slug}.local`},   'External Contractor',           'contractor_external')
    `;
    // External contractor gets external_firm_name populated.
    await tx`
      UPDATE users SET external_firm_name = 'ABC Carpentry Pte Ltd'
      WHERE firm_id = ${opts.firmId} AND role = 'contractor_external'
    `;

    const [client1] = await tx<{ id: string }[]>`
      INSERT INTO clients (firm_id, name, email, phone, address, pdpa_consent_at)
      VALUES (${opts.firmId}, ${opts.clientName}, 'client@example.sg', '+6591234567',
              'Blk 123 Demo Ave #10-01', now())
      RETURNING id
    `;

    const [lead] = await tx<{ id: string }[]>`
      INSERT INTO leads (firm_id, source, raw_input,
                         property_category, hdb_subtype, hdb_room_type,
                         floor_area_sqft, tenure, mop_status,
                         scope_summary,
                         budget_band_min_cents, budget_band_max_cents, timeline,
                         status, qualified_at, assigned_to)
      VALUES (${opts.firmId}, 'web',
              ${tx.json({ note: "seed", name: "Mr Tan", email: "client@example.sg", phone: "+6591234567", propertyAddress: "Blk 123 Demo Ave #10-01" })},
              'hdb'::property_category,
              'resale'::hdb_subtype,
              'four_room'::hdb_room_type,
              1000, 'leasehold_99'::tenure_type, 'past_mop',
              '4-room full renovation: hack one wall, tiling, electrical rewire, plumbing rework, flooring',
              ${opts.budgetMinCents}, ${opts.budgetMaxCents},
              '3 months', 'qualified', now(), ${designer!.id})
      RETURNING id
    `;

    const [project] = await tx<{ id: string }[]>`
      INSERT INTO projects (firm_id, lead_id, client_id, name, property_address, status,
                             property_category, hdb_subtype, hdb_room_type,
                             floor_area_sqft, tenure, mop_status)
      VALUES (${opts.firmId}, ${lead!.id}, ${client1!.id},
              ${opts.clientName + " Residence"}, 'Blk 123 Demo Ave #10-01', 'active',
              'hdb'::property_category, 'resale'::hdb_subtype, 'four_room'::hdb_room_type,
              1000, 'leasehold_99'::tenure_type, 'past_mop')
      RETURNING id
    `;

    // Overlapping SKUs across firms — makes RLS leaks visible.
    await tx`
      INSERT INTO material_items (firm_id, category, sku, description, unit,
                                  unit_cost_cents, markup_pct_bps, vendor,
                                  lead_time_days, hdb_approved, tags)
      VALUES
        (${opts.firmId}, 'tiling', 'TILE-001', 'Porcelain tile 600x600', 'sqft',
         850, 3500, 'Tile Co SG', 14, true, ARRAY['bathroom','floor']),
        (${opts.firmId}, 'carpentry', 'CARP-001', 'Kitchen cabinet carcass', 'linear_ft',
         18000, 4000, 'WoodWorks Pte Ltd', 21, true, ARRAY['kitchen']),
        (${opts.firmId}, 'lighting', 'LIGHT-001', 'Downlight 5W warm white', 'pc',
         2500, 4500, 'Lite SG', 7, true, ARRAY['ceiling'])
    `;

    await tx`
      INSERT INTO labor_rates (firm_id, trade, rate_cents, unit)
      VALUES
        (${opts.firmId}, 'carpentry', 42000, 'per_day'),
        (${opts.firmId}, 'tiling', 850, 'per_sqft'),
        (${opts.firmId}, 'painting', 350, 'per_sqft')
    `;

    const [quote] = await tx<{ id: string }[]>`
      INSERT INTO quotes (firm_id, project_id, version, status,
                          subtotal_cents, gst_cents, total_cents,
                          margin_pct_bps, generated_by_agent, portal_token)
      VALUES (${opts.firmId}, ${project!.id}, 1, 'draft',
              5000000, 450000, 5450000, 3500, false,
              ${"tok-" + opts.firmId.slice(0, 8)})
      RETURNING id
    `;

    await tx`
      INSERT INTO quote_line_items (firm_id, quote_id, position, category,
                                    description, qty, unit, unit_price_cents, total_cents)
      VALUES
        (${opts.firmId}, ${quote!.id}, 1, 'tiling',  'Master bath tiling', 60,  'sqft', 1500, 90000),
        (${opts.firmId}, ${quote!.id}, 2, 'carpentry', 'Kitchen cabinets', 12,  'linear_ft', 25000, 300000),
        (${opts.firmId}, ${quote!.id}, 3, 'painting', 'Whole unit 3-coat', 750, 'sqft', 550, 412500)
    `;

    // Phase 2+ scaffolded tables — seed one row each so the RLS test can
    // exercise UPDATE/DELETE/mutate-firm-id across every firm-scoped table.
    const [contract] = await tx<{ id: string }[]>`
      INSERT INTO contracts (firm_id, quote_id, status, terms_version)
      VALUES (${opts.firmId}, ${quote!.id}, 'draft', 'v1') RETURNING id
    `;
    void contract;

    const [invoice] = await tx<{ id: string }[]>`
      INSERT INTO invoices (firm_id, project_id, type, amount_cents, gst_cents, total_cents, status)
      VALUES (${opts.firmId}, ${project!.id}, 'deposit', 1000000, 90000, 1090000, 'draft')
      RETURNING id
    `;
    void invoice;

    await tx`
      INSERT INTO client_portal_events (firm_id, quote_id, event_type, payload)
      VALUES (${opts.firmId}, ${quote!.id}, 'viewed', ${tx.json({ via: "seed" })})
    `;

    await tx`
      INSERT INTO memory_chunks (firm_id, source_type, source_id, content)
      VALUES (${opts.firmId}, 'quote', ${quote!.id}, 'seed memory chunk')
    `;

    await tx`
      INSERT INTO agent_runs (firm_id, agent_name, input)
      VALUES (${opts.firmId}, 'seed', ${tx.json({ note: "seed" })})
    `;

    const [vendor] = await tx<{ id: string }[]>`
      INSERT INTO vendors (firm_id, name, uen, gst_registered, payment_terms_days, contact_email)
      VALUES (${opts.firmId}, 'Demo Vendor Pte Ltd', ${"V-" + opts.uen}, true, 30, 'ops@vendor.sg')
      RETURNING id
    `;

    const [po] = await tx<{ id: string }[]>`
      INSERT INTO purchase_orders (firm_id, project_id, vendor_id, status, total_cents, gst_cents, currency)
      VALUES (${opts.firmId}, ${project!.id}, ${vendor!.id}, 'draft', 500000, 45000, 'SGD')
      RETURNING id
    `;

    const [poLine] = await tx<{ id: string }[]>`
      INSERT INTO po_line_items (firm_id, po_id, description, qty, unit, unit_price_cents, total_cents)
      VALUES (${opts.firmId}, ${po!.id}, 'Demo supply', 1, 'lot', 500000, 500000)
      RETURNING id
    `;

    const [grn] = await tx<{ id: string }[]>`
      INSERT INTO goods_received_notes (firm_id, po_id)
      VALUES (${opts.firmId}, ${po!.id}) RETURNING id
    `;

    await tx`
      INSERT INTO grn_line_items (firm_id, grn_id, po_line_id, qty_received, condition)
      VALUES (${opts.firmId}, ${grn!.id}, ${poLine!.id}, 1, 'ok')
    `;

    const [si] = await tx<{ id: string }[]>`
      INSERT INTO supplier_invoices (firm_id, vendor_id, po_id, status, invoice_number,
                                     invoice_date, total_cents, gst_cents, currency)
      VALUES (${opts.firmId}, ${vendor!.id}, ${po!.id}, 'received',
              ${"INV-" + opts.uen}, '2026-04-01', 500000, 45000, 'SGD')
      RETURNING id
    `;

    await tx`
      INSERT INTO supplier_invoice_line_items (firm_id, supplier_invoice_id, description, qty, unit, unit_price_cents, total_cents)
      VALUES (${opts.firmId}, ${si!.id}, 'Demo invoice line', 1, 'lot', 500000, 500000)
    `;

    const [pr] = await tx<{ id: string }[]>`
      INSERT INTO payment_runs (firm_id, scheduled_for, status, total_cents)
      VALUES (${opts.firmId}, now(), 'draft', 500000) RETURNING id
    `;

    await tx`
      INSERT INTO payment_run_items (firm_id, payment_run_id, supplier_invoice_id, amount_cents, status)
      VALUES (${opts.firmId}, ${pr!.id}, ${si!.id}, 500000, 'pending')
    `;

    const [ingestion] = await tx<{ id: string }[]>`
      INSERT INTO ingestion_sources (firm_id, channel_type, config, is_active)
      VALUES (${opts.firmId}, 'email', ${tx.json({ inbox: "ops@firm.sg" })}, true)
      RETURNING id
    `;

    await tx`
      INSERT INTO documents (firm_id, source_channel, ingestion_source_id, storage_path,
                             mime_type, classifier_result, routing_status, routed_to)
      VALUES (${opts.firmId}, 'email', ${ingestion!.id}, ${"firm/" + opts.firmId + "/doc1.pdf"},
              'application/pdf', ${tx.json({ doc_type: "unknown" })}, 'pending', ${tx.json([])})
    `;

    await tx`
      INSERT INTO events (firm_id, name, subject_type, subject_id, payload)
      VALUES (${opts.firmId}, 'quote.created', 'quote', ${quote!.id}, ${tx.json({ via: "seed" })})
    `;

    const [integration] = await tx<{ id: string }[]>`
      INSERT INTO integrations (firm_id, provider, status, credentials)
      VALUES (${opts.firmId}, 'xero', 'pending', ${tx.json({})}) RETURNING id
    `;

    await tx`
      INSERT INTO sync_runs (firm_id, integration_id, status, records_synced)
      VALUES (${opts.firmId}, ${integration!.id}, 'completed', 0)
    `;

    await tx`
      INSERT INTO metrics_snapshots (firm_id, metric_key, period_type, period_start, period_end, value)
      VALUES (${opts.firmId}, 'quotes.count', 'daily', '2026-04-01', '2026-04-02', ${tx.json({ n: 1 })})
    `;

    const [def] = await tx<{ id: string }[]>`
      INSERT INTO report_definitions (firm_id, name, spec)
      VALUES (${opts.firmId}, 'Monthly activity', ${tx.json({ kind: "activity" })})
      RETURNING id
    `;

    await tx`
      INSERT INTO report_runs (firm_id, definition_id, output_url, delivered_to)
      VALUES (${opts.firmId}, ${def!.id}, NULL, ${tx.json([])})
    `;

    await tx`
      INSERT INTO firm_contract_templates (firm_id, version, content_md)
      VALUES (${opts.firmId}, 'v1', ${CONTRACT_TEMPLATE_V1})
      ON CONFLICT (firm_id, version) DO NOTHING
    `;

    // Phase 2 close: seed a single comms_messages row per firm.
    await tx`
      INSERT INTO comms_messages (firm_id, client_id, direction, channel, body, status)
      VALUES (${opts.firmId}, ${client1!.id}, 'outbound', 'phone_note', 'Seed note', 'sent')
    `;

    // ─── Slice 3C: Today View seed additions (deterministic + idempotent) ──
    // 1) Task for designer, due_date = today-3 (overdue, not completed)
    await tx`
      INSERT INTO tasks (firm_id, title, assignee_user_id, created_by_user_id, due_date, priority, status)
      SELECT ${opts.firmId}, '[3C] Overdue — review client brief', ${designer!.id}, ${designer!.id},
             (CURRENT_DATE - INTERVAL '3 days')::date, 'high', 'pending'
      WHERE NOT EXISTS (
        SELECT 1 FROM tasks WHERE firm_id=${opts.firmId} AND title='[3C] Overdue — review client brief'
      )
    `;
    // 2) Task for designer, due_date = today
    await tx`
      INSERT INTO tasks (firm_id, title, assignee_user_id, created_by_user_id, due_date, priority, status)
      SELECT ${opts.firmId}, '[3C] Today — confirm material order', ${designer!.id}, ${designer!.id},
             CURRENT_DATE, 'medium', 'pending'
      WHERE NOT EXISTS (
        SELECT 1 FROM tasks WHERE firm_id=${opts.firmId} AND title='[3C] Today — confirm material order'
      )
    `;

    // 3) Project owned by designer with a milestone target_date = today-5 (overdue)
    //    Also drives (5) — project in execution phase with no log for today.
    const [senior3c] = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE firm_id=${opts.firmId} AND role='senior_designer' LIMIT 1
    `;
    const [owner3c] = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE firm_id=${opts.firmId} AND role='owner' LIMIT 1
    `;

    // Check if designer-owned project already exists
    const [existingOwned] = await tx<{ id: string }[]>`
      SELECT id FROM projects WHERE firm_id=${opts.firmId} AND name='[3C] Designer-owned project' LIMIT 1
    `;
    let ownedProjectId: string;
    if (existingOwned) {
      ownedProjectId = existingOwned.id;
    } else {
      const [p3c] = await tx<{ id: string }[]>`
        INSERT INTO projects (firm_id, client_id, name, property_address, status,
                              current_phase, owner_user_id, property_category,
                              hdb_subtype, hdb_room_type)
        VALUES (${opts.firmId}, ${client1!.id}, '[3C] Designer-owned project',
                'Blk 321 3C Ave #03-03', 'active', 'carpentry', ${designer!.id},
                'condo'::property_category, 'not_applicable'::hdb_subtype, 'not_applicable'::hdb_room_type)
        RETURNING id
      `;
      ownedProjectId = p3c!.id;
    }

    // Overdue milestone on that project
    await tx`
      INSERT INTO project_milestones (firm_id, project_id, phase, milestone_type, title,
                                       target_date, status)
      SELECT ${opts.firmId}, ${ownedProjectId}, 'carpentry', 'custom',
             '[3C] Overdue milestone — carpentry inspection',
             (CURRENT_DATE - INTERVAL '5 days')::date, 'pending'
      WHERE NOT EXISTS (
        SELECT 1 FROM project_milestones
        WHERE firm_id=${opts.firmId} AND project_id=${ownedProjectId}
          AND title='[3C] Overdue milestone — carpentry inspection'
      )
    `;

    // 4) Pending approval where reviewer role = senior_designer
    //    Seed a quote in draft+pending_approval state, then an approval row.
    if (senior3c) {
      const [existingQ] = await tx<{ id: string }[]>`
        SELECT id FROM quotes WHERE firm_id=${opts.firmId} AND project_id=${ownedProjectId}
          AND version=99 LIMIT 1
      `;
      let q3cId: string;
      if (existingQ) {
        q3cId = existingQ.id;
      } else {
        const [q3c] = await tx<{ id: string }[]>`
          INSERT INTO quotes (firm_id, project_id, version, status,
                              subtotal_cents, gst_cents, total_cents, margin_pct_bps,
                              created_by_user_id)
          VALUES (${opts.firmId}, ${ownedProjectId}, 99, 'pending_approval',
                  10_000_00, 900_00, 10_900_00, 3200, ${designer!.id})
          RETURNING id
        `;
        q3cId = q3c!.id;
      }
      await tx`
        INSERT INTO approvals (firm_id, entity_type, entity_id, requested_by_user_id,
                               status, approval_context)
        SELECT ${opts.firmId}, 'quote', ${q3cId}, ${designer!.id},
               'pending',
               ${tx.json({ totalCents: 1090000, marginPctBps: 3200, seedTag: "[3C]", intendedReviewer: senior3c.id })}
        WHERE NOT EXISTS (
          SELECT 1 FROM approvals WHERE firm_id=${opts.firmId} AND entity_type='quote'
            AND entity_id=${q3cId} AND status='pending'
        )
      `;
    }
    void owner3c;

    // 5) Already covered by ownedProjectId having current_phase='carpentry' and no log for today.

    // 6) Inbound comms_messages > 24h with no outbound reply. Use a
    // dedicated client so the "Seed note" outbound doesn't make it look
    // replied (the NOT EXISTS predicate keys off same client+project).
    void ownedProjectId;
    const [client3c] = await tx<{ id: string }[]>`
      INSERT INTO clients (firm_id, name, email, pdpa_consent_at)
      SELECT ${opts.firmId}, '[3C] Upgrade Request Client', '3c@example.sg', now()
      WHERE NOT EXISTS (
        SELECT 1 FROM clients WHERE firm_id=${opts.firmId} AND name='[3C] Upgrade Request Client'
      )
      RETURNING id
    `;
    const client3cId = client3c?.id ?? (await tx<{ id: string }[]>`
      SELECT id FROM clients WHERE firm_id=${opts.firmId} AND name='[3C] Upgrade Request Client' LIMIT 1
    `)[0]!.id;
    await tx`
      INSERT INTO comms_messages (firm_id, client_id, direction, channel, body,
                                   status, created_at)
      SELECT ${opts.firmId}, ${client3cId}, 'inbound', 'email',
             '[3C] Hi, can we upgrade the kitchen cabinets to soft-close hinges? — seed',
             'delivered', (now() - INTERVAL '26 hours')
      WHERE NOT EXISTS (
        SELECT 1 FROM comms_messages
        WHERE firm_id=${opts.firmId} AND body LIKE '[3C] Hi, can we upgrade%'
      )
    `;

    // ─── Slice 3D.1 + 3D.1.5: Permits seed (idempotent by project_id, permit_type) ──
    // Detect on every project. Derive the legacy bucket from property_category.
    const allProjects = await tx<{ id: string; pc: string; ss: string | null }[]>`
      SELECT p.id, p.property_category::text AS pc, l.scope_summary AS ss
      FROM projects p
      LEFT JOIN leads l ON l.id = p.lead_id
      WHERE p.firm_id=${opts.firmId}
    `;
    for (const p of allProjects) {
      const bucket =
        p.pc === "hdb" ? "hdb"
        : ["condo","penthouse","cluster_house","apartment_non_strata","townhouse","walkup_apartment"].includes(p.pc) ? "condo"
        : ["landed_terrace","landed_semi_detached","landed_detached","landed_bungalow","good_class_bungalow"].includes(p.pc) ? "landed"
        : ["commercial_office","commercial_retail","commercial_fnb","shophouse_residential","shophouse_commercial_conservation","industrial","mixed_use"].includes(p.pc) ? "commercial"
        : null;
      if (!bucket) continue;
      const rules = await tx<{ permit_type: string; rationale: string; lead_time_days: number; scope_keywords: string[] }[]>`
        SELECT permit_type::text, rationale, lead_time_days, scope_keywords
        FROM permit_requirements
        WHERE is_active = true
          AND (property_type = ${bucket} OR property_type = 'any')
      `;
      const scope = (p.ss ?? "").toLowerCase();
      for (const r of rules) {
        const triggers = r.scope_keywords.filter((k) => k && scope.includes(k.toLowerCase()));
        if (triggers.length === 0) continue;
        await tx`
          INSERT INTO permits (firm_id, project_id, permit_type, status, rationale,
                                triggering_scope_items, lead_time_days)
          SELECT ${opts.firmId}, ${p.id}, ${r.permit_type}::permit_type, 'required_not_started',
                 ${r.rationale}, ${tx.json(triggers.map((t) => "scope:" + t))}::jsonb, ${r.lead_time_days}
          WHERE NOT EXISTS (
            SELECT 1 FROM permits WHERE firm_id=${opts.firmId} AND project_id=${p.id}
              AND permit_type=${r.permit_type}::permit_type
          )
        `;
        await tx`
          INSERT INTO permit_events (firm_id, permit_id, event_type, payload)
          SELECT ${opts.firmId}, p.id, 'detected',
                 ${tx.json({ rationale: r.rationale, seed: true })}::jsonb
          FROM permits p
          WHERE p.firm_id=${opts.firmId} AND p.project_id=${p.id}
            AND p.permit_type=${r.permit_type}::permit_type
            AND NOT EXISTS (
              SELECT 1 FROM permit_events WHERE permit_id=p.id AND event_type='detected'
            )
        `;
      }
    }

    // 2) Pick one project, advance one permit to 'submitted' >7d ago.
    await tx`
      UPDATE permits SET status='submitted',
        submitted_at=(now() - INTERVAL '8 days'),
        submission_reference=${"REF-" + opts.slug.slice(0,5).toUpperCase()},
        updated_at=now()
      WHERE id IN (
        SELECT id FROM permits
        WHERE firm_id=${opts.firmId} AND status='required_not_started'
        ORDER BY created_at ASC LIMIT 1
      )
    `;

    // 3) Pick one project, set permit 'approved' with expiry 25 days from today.
    await tx`
      UPDATE permits SET status='approved',
        decided_at=now(),
        expiry_date=(CURRENT_DATE + INTERVAL '25 days')::date,
        decision_notes='Seed-approved with expiry inside 30-day attention window.',
        updated_at=now()
      WHERE id IN (
        SELECT id FROM permits
        WHERE firm_id=${opts.firmId} AND status='required_not_started'
        ORDER BY created_at ASC LIMIT 1
      )
    `;

    // 4) Warn for projects in demolition+ without permits (no auto-create).
    const advanced = await tx<{ id: string; name: string }[]>`
      SELECT id, name FROM projects
      WHERE firm_id=${opts.firmId}
        AND current_phase IN ('demolition','carpentry','tiling_flooring','plumbing','electrical','painting','finishing','installation')
        AND NOT EXISTS (SELECT 1 FROM permits WHERE project_id=projects.id)
    `;
    if (advanced.length > 0) {
      console.warn(`[seed:permits] ${opts.slug}: ${advanced.length} advanced-phase project(s) without permits — manual review needed:`,
        advanced.map((a) => a.name));
    }

    // ─── Slice 3E: Subcontractors seed (idempotent by name within firm) ───
    const subSpecs: Array<{ name: string; trades: string[]; preferred?: boolean; status?: string }> = [
      { name: `[3E] Carpentry Co (${opts.slug})`, trades: ["carpentry"], preferred: true },
      { name: `[3E] TilingMaster (${opts.slug})`, trades: ["tiling"] },
      { name: `[3E] Spark Electrical (${opts.slug})`, trades: ["electrical", "general"] },
      { name: `[3E] Painters Plus (${opts.slug})`, trades: ["painting"] },
      { name: `[3E] AC & MEP Pro (${opts.slug})`, trades: ["aircon_mep", "plumbing"] },
    ];
    const subIds: Record<string, string> = {};
    for (const sp of subSpecs) {
      const tradesArr = sp.trades.map((t) => `'${t}'::trade`).join(",");
      const [row] = await tx<{ id: string }[]>`
        WITH ins AS (
          INSERT INTO subcontractors (firm_id, name, trades, preferred, status, contact_email, uen)
          SELECT ${opts.firmId}, ${sp.name},
                 ARRAY[${tx.unsafe(tradesArr)}]::trade[],
                 ${sp.preferred ?? false},
                 ${sp.status ?? "active"}::subcontractor_status,
                 ${`ops+${sp.name.replace(/[^a-z]+/gi, "").toLowerCase().slice(0, 12)}@sub.sg`},
                 ${`S-${opts.uen}-${sp.name.length}`}
          WHERE NOT EXISTS (SELECT 1 FROM subcontractors WHERE firm_id=${opts.firmId} AND name=${sp.name})
          RETURNING id
        )
        SELECT id FROM ins
        UNION ALL
        SELECT id FROM subcontractors WHERE firm_id=${opts.firmId} AND name=${sp.name}
        LIMIT 1
      `;
      subIds[sp.name] = row!.id;
    }

    // 1 dual-entity: link first sub to existing demo vendor.
    const firstSubId = subIds[subSpecs[0]!.name]!;
    await tx`
      UPDATE subcontractors SET linked_vendor_id=${vendor!.id}, updated_at=now()
      WHERE id=${firstSubId} AND linked_vendor_id IS NULL
    `;
    await tx`
      UPDATE vendors SET linked_subcontractor_id=${firstSubId}, updated_at=now()
      WHERE id=${vendor!.id}
    `;

    // 3-5 workers per sub.
    for (const subName of Object.keys(subIds)) {
      const sid = subIds[subName]!;
      const workerCount = 3 + (subName.length % 3);
      for (let i = 1; i <= workerCount; i++) {
        const wname = `[3E] ${subName.replace("[3E] ","").split(" ")[0]} Worker ${i}`;
        await tx`
          INSERT INTO subcontractor_workers (firm_id, subcontractor_id, name, role, phone, status)
          SELECT ${opts.firmId}, ${sid}, ${wname}, ${i === 1 ? "lead" : "crew"},
                 ${`+65${90000000 + i * 1111}`}, 'active'::worker_status
          WHERE NOT EXISTS (
            SELECT 1 FROM subcontractor_workers WHERE firm_id=${opts.firmId} AND subcontractor_id=${sid} AND name=${wname}
          )
        `;
      }
    }

    // Current rate card per (sub, primary trade).
    for (const sp of subSpecs) {
      const sid = subIds[sp.name]!;
      const primaryTrade = sp.trades[0]!;
      const rate = 1500 + (sp.name.length * 50);
      await tx`
        INSERT INTO subcontractor_rate_cards (firm_id, subcontractor_id, trade, unit, rate_cents, currency, effective_from)
        SELECT ${opts.firmId}, ${sid}, ${primaryTrade}::trade, 'sqft', ${rate}, 'SGD', CURRENT_DATE
        WHERE NOT EXISTS (
          SELECT 1 FROM subcontractor_rate_cards
          WHERE firm_id=${opts.firmId} AND subcontractor_id=${sid} AND trade=${primaryTrade}::trade AND effective_to IS NULL
        )
      `;
    }

    // 2-3 superseded rate cards on the carpentry sub.
    {
      const carpId = subIds[subSpecs[0]!.name]!;
      const histCount = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n FROM subcontractor_rate_cards
        WHERE firm_id=${opts.firmId} AND subcontractor_id=${carpId} AND effective_to IS NOT NULL
      `;
      if ((histCount[0]?.n ?? 0) === 0) {
        await tx`
          INSERT INTO subcontractor_rate_cards (firm_id, subcontractor_id, trade, unit, rate_cents,
                                                 effective_from, effective_to, notes)
          VALUES
            (${opts.firmId}, ${carpId}, 'carpentry'::trade, 'sqft', 1200,
              (CURRENT_DATE - INTERVAL '180 days')::date, (CURRENT_DATE - INTERVAL '90 days')::date, 'Initial rate'),
            (${opts.firmId}, ${carpId}, 'carpentry'::trade, 'sqft', 1350,
              (CURRENT_DATE - INTERVAL '90 days')::date, (CURRENT_DATE - INTERVAL '1 days')::date, 'Q3 increase')
        `;
      }
    }

    // Assignments mixed across firm projects.
    const subList = Object.values(subIds);
    const projectsForAssign = await tx<{ id: string }[]>`
      SELECT id FROM projects WHERE firm_id=${opts.firmId} ORDER BY created_at ASC LIMIT 3
    `;
    const lifecycleStatuses = ["proposed", "engaged", "completed", "engaged", "proposed"] as const;
    for (let i = 0; i < Math.min(5, subList.length * Math.max(1, projectsForAssign.length)); i++) {
      const subId = subList[i % subList.length]!;
      const projId = projectsForAssign[i % Math.max(1, projectsForAssign.length)]?.id;
      if (!projId) break;
      const status = lifecycleStatuses[i % lifecycleStatuses.length]!;
      const trade = ["painting","tiling","carpentry","electrical","plumbing"][i % 5]!;
      const start = `(CURRENT_DATE + INTERVAL '${i * 5} days')::date`;
      const end = `(CURRENT_DATE + INTERVAL '${i * 5 + 7} days')::date`;
      await tx`
        INSERT INTO subcontractor_project_assignments
          (firm_id, subcontractor_id, project_id, trade, status, start_date, end_date,
           agreed_rate_cents, agreed_unit, scope_summary, approved_at, approved_by_user_id, completed_at)
        SELECT ${opts.firmId}, ${subId}, ${projId}, ${trade}::trade, ${status}::subcontractor_engagement_status,
               ${tx.unsafe(start)}, ${tx.unsafe(end)},
               2000, 'sqft', ${`Seed ${trade} scope #${i + 1}`},
               ${status === "engaged" || status === "completed" ? tx`now()` : null},
               ${status === "engaged" || status === "completed" ? designer!.id : null},
               ${status === "completed" ? tx`now()` : null}
        WHERE NOT EXISTS (
          SELECT 1 FROM subcontractor_project_assignments
          WHERE firm_id=${opts.firmId} AND subcontractor_id=${subId} AND project_id=${projId} AND trade=${trade}::trade
        )
      `;
    }

    // Compliance docs:
    //   1 sub with expiry within 25 days, 1 sub with already-expired status.
    {
      const sid1 = subList[0]!;
      const sid2 = subList[1]!;
      await tx`
        INSERT INTO subcontractor_compliance_docs
          (firm_id, subcontractor_id, doc_type, reference, issuer, issued_on, expires_on, status)
        SELECT ${opts.firmId}, ${sid1}, 'BizFile', ${`BIZ-${opts.slug}`}, 'ACRA',
               (CURRENT_DATE - INTERVAL '300 days')::date,
               (CURRENT_DATE + INTERVAL '25 days')::date, 'expiring'
        WHERE NOT EXISTS (
          SELECT 1 FROM subcontractor_compliance_docs
          WHERE firm_id=${opts.firmId} AND subcontractor_id=${sid1} AND doc_type='BizFile'
        )
      `;
      await tx`
        INSERT INTO subcontractor_compliance_docs
          (firm_id, subcontractor_id, doc_type, reference, issuer, issued_on, expires_on, status)
        SELECT ${opts.firmId}, ${sid2}, 'WSH Cert', ${`WSH-${opts.slug}`}, 'MOM',
               (CURRENT_DATE - INTERVAL '500 days')::date,
               (CURRENT_DATE - INTERVAL '20 days')::date, 'expired'
        WHERE NOT EXISTS (
          SELECT 1 FROM subcontractor_compliance_docs
          WHERE firm_id=${opts.firmId} AND subcontractor_id=${sid2} AND doc_type='WSH Cert'
        )
      `;
    }

    // Availability blackout for one sub (deterministic).
    {
      const sid = subList[2]!;
      await tx`
        INSERT INTO subcontractor_availability
          (firm_id, subcontractor_id, start_date, end_date, kind, notes)
        SELECT ${opts.firmId}, ${sid},
               (CURRENT_DATE + INTERVAL '40 days')::date,
               (CURRENT_DATE + INTERVAL '50 days')::date,
               'blackout', 'Annual leave (seed)'
        WHERE NOT EXISTS (
          SELECT 1 FROM subcontractor_availability
          WHERE firm_id=${opts.firmId} AND subcontractor_id=${sid} AND kind='blackout'
        )
      `;
    }

    // Seed one rating against any completed assignment so the ratings table
    // has Firm-A and Firm-B rows (RLS Case F requirement).
    {
      const [completed] = await tx<{ id: string; sub: string }[]>`
        SELECT id, subcontractor_id AS sub FROM subcontractor_project_assignments
        WHERE firm_id=${opts.firmId} AND status='completed' LIMIT 1
      `;
      if (completed) {
        await tx`
          INSERT INTO subcontractor_ratings
            (firm_id, subcontractor_id, assignment_id, rated_by_user_id,
             rating, on_time, quality, communication, comments)
          SELECT ${opts.firmId}, ${completed.sub}, ${completed.id}, ${designer!.id},
                 4, true, 4, 4, '[3E] Seed rating — solid work'
          WHERE NOT EXISTS (
            SELECT 1 FROM subcontractor_ratings
            WHERE firm_id=${opts.firmId} AND assignment_id=${completed.id}
          )
        `;
      } else {
        // Fallback: synthesize a completed assignment so we always have a
        // rating row to satisfy RLS Case F.
        const fallbackSub = subList[0]!;
        const fallbackProj = projectsForAssign[0]?.id;
        if (fallbackProj) {
          const [aRow] = await tx<{ id: string }[]>`
            INSERT INTO subcontractor_project_assignments
              (firm_id, subcontractor_id, project_id, trade, status,
               start_date, end_date, completed_at, scope_summary)
            VALUES (${opts.firmId}, ${fallbackSub}, ${fallbackProj}, 'general'::trade,
                    'completed'::subcontractor_engagement_status,
                    (CURRENT_DATE - INTERVAL '30 days')::date,
                    (CURRENT_DATE - INTERVAL '5 days')::date, now(),
                    '[3E] Seed completed assignment for rating fallback')
            ON CONFLICT DO NOTHING
            RETURNING id
          `;
          if (aRow) {
            await tx`
              INSERT INTO subcontractor_ratings
                (firm_id, subcontractor_id, assignment_id, rated_by_user_id, rating, on_time, quality, comments)
              VALUES (${opts.firmId}, ${fallbackSub}, ${aRow.id}, ${designer!.id}, 4, true, 4, '[3E] Seed rating fallback')
            `;
          }
        }
      }
    }

    // Refresh metrics for every sub via the same SQL transaction.
    for (const sid of subList) {
      const [a] = await tx<{ total: number; active: number; completed: number; cancelled: number; lastAt: Date | null }[]>`
        SELECT count(*)::int AS total,
               count(*) FILTER (WHERE status IN ('proposed','engaged'))::int AS active,
               count(*) FILTER (WHERE status='completed')::int AS completed,
               count(*) FILTER (WHERE status='cancelled')::int AS cancelled,
               max(updated_at) AS "lastAt"
        FROM subcontractor_project_assignments
        WHERE firm_id=${opts.firmId} AND subcontractor_id=${sid}
      `;
      const [exp] = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n FROM subcontractor_compliance_docs
        WHERE firm_id=${opts.firmId} AND subcontractor_id=${sid} AND status IN ('expiring','expired')
      `;
      const expCount = exp?.n ?? 0;
      const complianceBps = Math.max(0, Math.min(10000, 10000 - 1000 * expCount));
      const reliabilityBps = Math.round(0.4 * 0 + 0.3 * 0 + 0.2 * 10000 + 0.1 * complianceBps);
      await tx`
        INSERT INTO subcontractor_metrics
          (firm_id, subcontractor_id, computed_at, total_assignments, active_assignments,
           completed_assignments, cancelled_assignments, on_time_rate_bps, avg_rating_bps,
           dispute_rate_bps, compliance_currency_bps, reliability_score_bps, last_assignment_at)
        VALUES (${opts.firmId}, ${sid}, now(),
                ${a!.total}, ${a!.active}, ${a!.completed}, ${a!.cancelled},
                NULL, NULL, 0, ${complianceBps}, ${reliabilityBps}, ${a!.lastAt})
        ON CONFLICT (firm_id, subcontractor_id) DO UPDATE
          SET computed_at=EXCLUDED.computed_at,
              total_assignments=EXCLUDED.total_assignments,
              active_assignments=EXCLUDED.active_assignments,
              completed_assignments=EXCLUDED.completed_assignments,
              cancelled_assignments=EXCLUDED.cancelled_assignments,
              compliance_currency_bps=EXCLUDED.compliance_currency_bps,
              reliability_score_bps=EXCLUDED.reliability_score_bps,
              last_assignment_at=EXCLUDED.last_assignment_at
      `;
    }

    // ─── Slice 3D.2-A: CaseTrust + MOM + safety seed (idempotent) ────
    // 1) Pick the primary project for this firm.
    const [primaryProj] = await tx<{ id: string; clientId: string }[]>`
      SELECT id, client_id AS "clientId" FROM projects
      WHERE firm_id = ${opts.firmId} AND name = ${opts.clientName + " Residence"}
      LIMIT 1
    `;
    if (primaryProj) {
      // Disputes — one per firm in 'raised' state.
      const [dispute] = await tx<{ id: string }[]>`
        WITH ins AS (
          INSERT INTO casetrust_disputes (firm_id, project_id, client_id, category,
                                          status, title, description, raised_by_party,
                                          amount_in_dispute_cents)
          SELECT ${opts.firmId}, ${primaryProj.id}, ${primaryProj.clientId},
                 'workmanship_quality'::dispute_category, 'raised'::dispute_status,
                 ${"[3D.2] Tile alignment dispute (" + opts.slug + ")"},
                 'Client raised concern over tile alignment in master bath.', 'client',
                 250000
          WHERE NOT EXISTS (
            SELECT 1 FROM casetrust_disputes
            WHERE firm_id=${opts.firmId} AND project_id=${primaryProj.id}
              AND title=${"[3D.2] Tile alignment dispute (" + opts.slug + ")"}
          )
          RETURNING id
        )
        SELECT id FROM ins
        UNION ALL
        SELECT id FROM casetrust_disputes
        WHERE firm_id=${opts.firmId} AND project_id=${primaryProj.id}
          AND title=${"[3D.2] Tile alignment dispute (" + opts.slug + ")"}
        LIMIT 1
      `;
      if (dispute) {
        await tx`
          INSERT INTO dispute_events (firm_id, dispute_id, event_type, to_status, payload)
          SELECT ${opts.firmId}, ${dispute.id}, 'dispute.raised', 'raised'::dispute_status,
                 ${tx.json({ note: "seed" })}
          WHERE NOT EXISTS (
            SELECT 1 FROM dispute_events
            WHERE firm_id=${opts.firmId} AND dispute_id=${dispute.id} AND event_type='dispute.raised'
          )
        `;
      }

      // Deposit protection on the primary project.
      const [protection] = await tx<{ id: string }[]>`
        WITH ins AS (
          INSERT INTO deposit_protections (firm_id, project_id, protection_status,
                                           total_deposit_cents, escrow_provider, escrow_reference)
          SELECT ${opts.firmId}, ${primaryProj.id}, 'held_in_escrow'::deposit_protection_status,
                 1000000, 'CaseTrust Escrow', ${"CT-ESC-" + opts.slug}
          WHERE NOT EXISTS (
            SELECT 1 FROM deposit_protections
            WHERE firm_id=${opts.firmId} AND project_id=${primaryProj.id}
          )
          RETURNING id
        )
        SELECT id FROM ins
        UNION ALL
        SELECT id FROM deposit_protections
        WHERE firm_id=${opts.firmId} AND project_id=${primaryProj.id}
        LIMIT 1
      `;
      // Wire one schedule entry to an existing milestone — ensure at least one exists.
      if (protection) {
        await tx`
          INSERT INTO project_milestones (firm_id, project_id, phase, milestone_type, title, target_date, status)
          SELECT ${opts.firmId}, ${primaryProj.id}, 'permit_submission'::project_phase,
                 'permit_filed'::milestone_type, '[3D.2] Deposit-release milestone (seed)',
                 (CURRENT_DATE + 30), 'pending'::milestone_status
          WHERE NOT EXISTS (
            SELECT 1 FROM project_milestones
            WHERE firm_id=${opts.firmId} AND project_id=${primaryProj.id}
              AND title='[3D.2] Deposit-release milestone (seed)'
          )
        `;
        const [aMilestone] = await tx<{ id: string }[]>`
          SELECT id FROM project_milestones
          WHERE firm_id=${opts.firmId} AND project_id=${primaryProj.id}
          ORDER BY sort_order ASC LIMIT 1
        `;
        if (aMilestone) {
          await tx`
            INSERT INTO deposit_release_milestones (firm_id, deposit_protection_id, milestone_id,
                                                    release_pct_bps, release_amount_cents)
            SELECT ${opts.firmId}, ${protection.id}, ${aMilestone.id}, 5000, 500000
            WHERE NOT EXISTS (
              SELECT 1 FROM deposit_release_milestones
              WHERE firm_id=${opts.firmId} AND deposit_protection_id=${protection.id}
                AND milestone_id=${aMilestone.id}
            )
          `;
        }
      }

      // Workplace incident — one minor, plus an attachment to an existing document.
      const [incident] = await tx<{ id: string }[]>`
        WITH ins AS (
          INSERT INTO workplace_incidents (firm_id, project_id, severity, status,
                                            title, description, location_at_site,
                                            mom_form_1a_required)
          SELECT ${opts.firmId}, ${primaryProj.id}, 'minor'::incident_severity,
                 'reported'::incident_status,
                 ${"[3D.2] Minor cut on hand (" + opts.slug + ")"},
                 'Worker sustained a minor cut while handling tile offcut. First-aid administered on site.',
                 'master bathroom', false
          WHERE NOT EXISTS (
            SELECT 1 FROM workplace_incidents
            WHERE firm_id=${opts.firmId} AND project_id=${primaryProj.id}
              AND title=${"[3D.2] Minor cut on hand (" + opts.slug + ")"}
          )
          RETURNING id
        )
        SELECT id FROM ins
        UNION ALL
        SELECT id FROM workplace_incidents
        WHERE firm_id=${opts.firmId} AND project_id=${primaryProj.id}
          AND title=${"[3D.2] Minor cut on hand (" + opts.slug + ")"}
        LIMIT 1
      `;
      if (incident) {
        const [doc] = await tx<{ id: string }[]>`
          SELECT id FROM documents WHERE firm_id=${opts.firmId} ORDER BY created_at ASC LIMIT 1
        `;
        if (doc) {
          await tx`
            INSERT INTO incident_attachments (firm_id, incident_id, document_id, caption)
            SELECT ${opts.firmId}, ${incident.id}, ${doc.id}, 'site photo'
            WHERE NOT EXISTS (
              SELECT 1 FROM incident_attachments
              WHERE firm_id=${opts.firmId} AND incident_id=${incident.id} AND document_id=${doc.id}
            )
          `;
        }
      }
    }

    // 2) Set MOM work-permit fields on a couple of workers.
    await tx`
      UPDATE subcontractor_workers SET
        nationality = 'Bangladeshi',
        work_permit_type = 'work_permit'::work_permit_type,
        work_permit_number = 'WP' || substr(id::text, 1, 6),
        work_permit_expiry_date = (CURRENT_DATE + 60),
        work_permit_status = 'valid'::work_permit_status,
        passport_number_masked = '***1234',
        basic_salary_cents = 180000,
        updated_at = now()
      WHERE firm_id = ${opts.firmId}
        AND work_permit_type = 'not_applicable'::work_permit_type
        AND id IN (
          SELECT id FROM subcontractor_workers
          WHERE firm_id = ${opts.firmId}
          ORDER BY created_at ASC LIMIT 2
        )
    `;
    // BizSAFE on first sub.
    await tx`
      UPDATE subcontractors SET
        bizsafe_level = 'level_3',
        bizsafe_expiry_date = (CURRENT_DATE + 365),
        updated_at = now()
      WHERE firm_id = ${opts.firmId}
        AND bizsafe_level IS NULL
        AND id = (SELECT id FROM subcontractors WHERE firm_id=${opts.firmId} ORDER BY created_at ASC LIMIT 1)
    `;
  });
}

const CONTRACT_TEMPLATE_V1 = `INTERIOR DESIGN SERVICES AGREEMENT

Between: \${firm_name} (UEN: \${firm_uen})
And: \${client_name}, residing at \${client_address}

Project: \${project_name}
Site Address: \${project_address}

1. SCOPE OF WORK
\${scope_summary}

2. CONTRACT VALUE
Total contract value: SGD \${total_sgd} (inclusive of GST at \${gst_rate}%)

3. PAYMENT SCHEDULE
\${payment_schedule_text}

4. TIMELINE
\${timeline_text}

5. VARIATIONS
Any variation to the scope shall be documented as a Variation Order and may affect the contract value and timeline. No verbal variations shall be enforceable.

6. CASETRUST
\${casetrust_block}

7. PDPA
By signing, the Client consents to \${firm_name}'s collection and processing of personal data for the purposes of this Project, in accordance with the Personal Data Protection Act 2012 (Singapore).

8. GOVERNING LAW
This Agreement is governed by the laws of Singapore.

Signed at \${signed_location} on \${signed_date}
By: \${signed_by_name}`;

async function main() {
  console.log("clearing existing seed data...");
  // Deletions cascade through FKs. Must run per-firm under the right GUC
  // because FORCE RLS also applies to DELETE. Unset GUC first so the
  // safety-deny behavior is demonstrated — then per-firm under each GUC.
  for (const id of [FIRM_A, FIRM_B]) {
    await client.begin(async (tx) => {
      await tx`SELECT set_config('app.firm_id', ${id}, true)`;
      await tx`DELETE FROM firms WHERE id = ${id}`;
    });
  }

  console.log("seeding Firm A...");
  await seedFirm({
    firmId: FIRM_A,
    firmName: "Alpha Interiors Pte Ltd",
    slug: "alpha-interiors",
    uen: "202100001A",
    designerEmail: "designer@alpha.sg",
    clientName: "Mr Tan",
    budgetMinCents: 4000000,
    budgetMaxCents: 6000000,
    invoicePrefix: "ALPHA",
    depositPctBps: 2000,
    casetrustRegistered: true,
    casetrustNumber: "CT-2024-ALPHA",
  });

  console.log("seeding Firm B...");
  await seedFirm({
    firmId: FIRM_B,
    firmName: "Bravo Design Studio",
    slug: "bravo-design-studio",
    uen: "202100002B",
    designerEmail: "designer@bravo.sg",
    clientName: "Mr Tan", // same name on purpose
    budgetMinCents: 5000000,
    budgetMaxCents: 8000000,
    invoicePrefix: "BRAVO",
    depositPctBps: 3000,
    casetrustRegistered: false,
    casetrustNumber: null,
  });

  console.log("seeding file-ux demo data (3F-A)...");
  await seedFileUxDemo(FIRM_A);
  await seedFileUxDemo(FIRM_B);

  console.log("seeding client lifecycle data (3H-A.2)...");
  await seedClientLifecycleData(FIRM_A);
  await seedClientLifecycleData(FIRM_B);

  console.log("seeding financial-intelligence demo data...");
  await seedFinancialIntelligenceDemo(FIRM_A);
  await seedFinancialIntelligenceDemo(FIRM_B);

  console.log("refreshing financial-intelligence snapshots...");
  // Inline import — keep seed self-contained when run via tsx.
  const { refreshAllFinancialMetrics } = await import("../lib/db/queries/financial-metrics");
  await refreshAllFinancialMetrics(FIRM_A);
  await refreshAllFinancialMetrics(FIRM_B);

  // Defensive reconciliation — every fully-paid invoice has
  // paid_amount_cents = total_cents. Mirrors migration 0024's backfill
  // so seed paths that didn't set the column individually are caught.
  await client`
    UPDATE invoices SET paid_amount_cents = total_cents
     WHERE paid_at IS NOT NULL AND paid_amount_cents <> total_cents
  `;

  console.log("seed complete");
  console.log(`  FIRM_A = ${FIRM_A}`);
  console.log(`  FIRM_B = ${FIRM_B}`);
}

/**
 * Promote the per-firm seeded quote/invoice/supplier_invoice through statuses
 * so financial intelligence has real numbers, then add a vendor with a large
 * supplier_invoice to force a concentration risk (>30% YTD) and a synthetic
 * cost overrun to push margin_variance_pct_bps below -1000. Idempotent.
 */
async function seedFinancialIntelligenceDemo(firmId: string) {
  await client.begin(async (tx) => {
    await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;

    // 1) Accept the seeded quote (provides quoted revenue + costs).
    await tx`
      UPDATE quotes SET status = 'accepted', accepted_at = COALESCE(accepted_at, now()), sent_at = COALESCE(sent_at, now() - interval '5 days')
       WHERE firm_id = ${firmId} AND status IN ('draft','sent')
    `;

    // 2) Mark seeded invoice as paid (provides actual revenue) — pick the first one.
    // paid_amount_cents = total_cents to mirror the schema-fixes
    // backfill invariant (a fully-paid invoice has paid_amount = total).
    await tx`
      UPDATE invoices SET status = 'paid', due_date = COALESCE(due_date, now() - interval '20 days'),
                          paid_at = now() - interval '5 days',
                          paid_amount_cents = total_cents
       WHERE firm_id = ${firmId} AND id IN (SELECT id FROM invoices WHERE firm_id = ${firmId} ORDER BY created_at LIMIT 1)
    `;

    // 3) Add a second invoice that's overdue (sent, due-date in past) → AR aging.
    const [proj] = await tx<{ id: string }[]>`SELECT id FROM projects WHERE firm_id = ${firmId} LIMIT 1`;
    if (proj) {
      await tx`
        INSERT INTO invoices (firm_id, project_id, type, amount_cents, gst_cents, total_cents, status, due_date)
        SELECT ${firmId}, ${proj.id}, 'progress', 800000, 72000, 872000, 'sent',
               now() - interval '45 days'
         WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE firm_id = ${firmId} AND type = 'progress' AND amount_cents = 800000)
      `;
    }

    // 4) Mark the seeded supplier_invoice as paid (actual cost).
    await tx`
      UPDATE supplier_invoices SET status = 'paid'
       WHERE firm_id = ${firmId} AND status IN ('received','matching','matched','approved','discrepancy')
         AND total_cents = 500000
    `;

    // 4b) Promote one subcontractor assignment to completed with high agreed_rate
    //     → forces subcontractor concentration + actual cost overrun.
    if (proj) {
      const [sub] = await tx<{ id: string }[]>`SELECT id FROM subcontractors WHERE firm_id = ${firmId} LIMIT 1`;
      if (sub) {
        await tx`
          INSERT INTO subcontractor_project_assignments
            (firm_id, subcontractor_id, project_id, trade, status, scope_summary, agreed_rate_cents, completed_at)
          VALUES (${firmId}, ${sub.id}, ${proj.id}, 'painting', 'completed',
                  'Demo completed assignment for finance', 7500000, now() - interval '5 days')
          ON CONFLICT DO NOTHING
        `;
      }
    }

    // 5) Add a "BigVendor" with one large supplier_invoice (>50% of YTD spend) → concentration.
    const [bigVendor] = await tx<{ id: string }[]>`
      INSERT INTO vendors (firm_id, name, uen, gst_registered, payment_terms_days)
      VALUES (${firmId}, 'BigVendor Concentration Pte Ltd', ${"VBV-" + firmId.slice(0, 4)}, true, 30)
      ON CONFLICT DO NOTHING
      RETURNING id
    `;
    let vendorId = bigVendor?.id;
    if (!vendorId) {
      const r = await tx<{ id: string }[]>`SELECT id FROM vendors WHERE firm_id = ${firmId} AND name = 'BigVendor Concentration Pte Ltd'`;
      vendorId = r[0]?.id;
    }
    if (vendorId && proj) {
      const [poBig] = await tx<{ id: string }[]>`
        INSERT INTO purchase_orders (firm_id, project_id, vendor_id, status, total_cents, gst_cents, currency)
        VALUES (${firmId}, ${proj.id}, ${vendorId}, 'fulfilled', 5000000, 450000, 'SGD')
        RETURNING id
      `;
      await tx`
        INSERT INTO supplier_invoices (firm_id, vendor_id, po_id, status, invoice_number, invoice_date, due_date, total_cents, gst_cents, currency)
        VALUES (${firmId}, ${vendorId}, ${poBig!.id}, 'paid',
                ${"INV-BIG-" + firmId.slice(0, 4)}, CURRENT_DATE - 7, CURRENT_DATE + 14, 5000000, 450000, 'SGD')
        ON CONFLICT DO NOTHING
      `;
    }
  });
}

/**
 * Slice 3F-A — file UX demo data. Idempotent, uses placeholder file_url
 * paths (verify scripts assert row presence, not real bytes).
 *
 * Per project:
 *   - 3 sample documents distributed across default folders.
 *   - One document with 2 versions for version history.
 *   - One upload_session_id grouping a 3-file batch.
 */
async function seedFileUxDemo(firmId: string) {
  await client.begin(async (tx) => {
    await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
    const projects = await tx<{ id: string }[]>`
      SELECT id FROM projects WHERE firm_id = ${firmId} ORDER BY created_at LIMIT 5
    `;
    if (projects.length === 0) return;

    // Ensure system default folders exist for every project (mirrors the
    // migration backfill so seed-after-cascade-delete is correct).
    const DEFAULTS: ReadonlyArray<readonly [string, number]> = [
      ["Brief", 1], ["Design", 2], ["Permits", 3], ["Quotes", 4],
      ["Progress Photos", 5], ["Handover", 6], ["Other", 7],
    ];
    for (const p of projects) {
      for (const [name, sortOrder] of DEFAULTS) {
        await tx`
          INSERT INTO document_folders (firm_id, project_id, parent_folder_id, name, system_default, sort_order)
          SELECT ${firmId}, ${p.id}, NULL, ${name}, true, ${sortOrder}
           WHERE NOT EXISTS (
             SELECT 1 FROM document_folders f
              WHERE f.firm_id = ${firmId} AND f.project_id = ${p.id}
                AND f.parent_folder_id IS NULL AND lower(f.name) = lower(${name})
           )
        `;
      }
    }

    for (const p of projects) {
      // System-default folders backfilled by 0022 migration. Pick "Brief".
      const [briefFolder] = await tx<{ id: string }[]>`
        SELECT id FROM document_folders WHERE firm_id = ${firmId}
          AND project_id = ${p.id} AND parent_folder_id IS NULL AND lower(name) = 'brief'
        LIMIT 1
      `;
      const [designFolder] = await tx<{ id: string }[]>`
        SELECT id FROM document_folders WHERE firm_id = ${firmId}
          AND project_id = ${p.id} AND parent_folder_id IS NULL AND lower(name) = 'design'
        LIMIT 1
      `;
      const [photosFolder] = await tx<{ id: string }[]>`
        SELECT id FROM document_folders WHERE firm_id = ${firmId}
          AND project_id = ${p.id} AND parent_folder_id IS NULL AND lower(name) = 'progress photos'
        LIMIT 1
      `;
      if (!briefFolder || !designFolder || !photosFolder) continue;

      // 1) Single Brief PDF
      const [doc1] = await tx<{ id: string }[]>`
        INSERT INTO documents
          (firm_id, source_channel, storage_path, mime_type, size_bytes, original_filename,
           classifier_result, routing_status, associated_project_id, folder_id,
           original_mime_type, original_file_size_bytes, display_name)
        SELECT ${firmId}, 'upload', ${"firm/" + firmId + "/brief-" + p.id.slice(0, 8) + ".pdf"},
               'application/pdf', 102400, 'project-brief.pdf',
               ${tx.json({ doc_type: "brief" })}, 'routed',
               ${p.id}, ${briefFolder.id},
               'application/pdf', 102400, 'Project brief'
         WHERE NOT EXISTS (
           SELECT 1 FROM documents WHERE firm_id = ${firmId} AND associated_project_id = ${p.id}
             AND original_filename = 'project-brief.pdf'
         )
        RETURNING id
      `;
      if (doc1) {
        const [v1] = await tx<{ id: string }[]>`
          INSERT INTO document_versions (firm_id, document_id, version_number, file_url,
            mime_type, file_size_bytes, is_current)
          VALUES (${firmId}, ${doc1.id}, 1,
                  ${"firm/" + firmId + "/brief-" + p.id.slice(0, 8) + ".pdf"},
                  'application/pdf', 102400, true)
          RETURNING id
        `;
        await tx`UPDATE documents SET current_version_id = ${v1!.id} WHERE id = ${doc1.id}`;
      }

      // 2) Design image (with two versions)
      const [doc2] = await tx<{ id: string }[]>`
        INSERT INTO documents
          (firm_id, source_channel, storage_path, mime_type, size_bytes, original_filename,
           classifier_result, routing_status, associated_project_id, folder_id,
           original_mime_type, original_file_size_bytes, display_name)
        SELECT ${firmId}, 'upload', ${"firm/" + firmId + "/design-v2-" + p.id.slice(0, 8) + ".jpg"},
               'image/jpeg', 204800, 'living-room-design-v2.jpg',
               ${tx.json({ doc_type: "design" })}, 'routed',
               ${p.id}, ${designFolder.id},
               'image/jpeg', 200000, 'Living room v2'
         WHERE NOT EXISTS (
           SELECT 1 FROM documents WHERE firm_id = ${firmId} AND associated_project_id = ${p.id}
             AND original_filename = 'living-room-design-v2.jpg'
         )
        RETURNING id
      `;
      if (doc2) {
        const [vA] = await tx<{ id: string }[]>`
          INSERT INTO document_versions (firm_id, document_id, version_number, file_url,
            mime_type, file_size_bytes, is_current, replacement_reason)
          VALUES (${firmId}, ${doc2.id}, 1,
                  ${"firm/" + firmId + "/design-v1-" + p.id.slice(0, 8) + ".jpg"},
                  'image/jpeg', 200000, false, NULL)
          RETURNING id
        `;
        const [vB] = await tx<{ id: string }[]>`
          INSERT INTO document_versions (firm_id, document_id, version_number, file_url,
            mime_type, file_size_bytes, is_current, replacement_reason)
          VALUES (${firmId}, ${doc2.id}, 2,
                  ${"firm/" + firmId + "/design-v2-" + p.id.slice(0, 8) + ".jpg"},
                  'image/jpeg', 204800, true, 'Updated palette per client feedback')
          RETURNING id
        `;
        await tx`UPDATE documents SET current_version_id = ${vB!.id} WHERE id = ${doc2.id}`;
        // touch vA so it's referenced (idempotent guard)
        void vA;
      }

      // 3) Bulk upload session — 3 progress photos sharing upload_session_id
      const sessionRows = await tx<{ id: string }[]>`
        SELECT id FROM documents WHERE firm_id = ${firmId} AND associated_project_id = ${p.id}
          AND upload_session_id IS NOT NULL LIMIT 1
      `;
      if (sessionRows.length === 0) {
        const sessionId = "00000000-0000-0000-0000-" + p.id.replace(/-/g, "").slice(0, 12);
        for (let i = 1; i <= 3; i++) {
          const fname = `progress-${i}.png`;
          const [doc] = await tx<{ id: string }[]>`
            INSERT INTO documents
              (firm_id, source_channel, storage_path, mime_type, size_bytes, original_filename,
               classifier_result, routing_status, associated_project_id, folder_id,
               original_mime_type, original_file_size_bytes, upload_session_id)
            VALUES (${firmId}, 'upload',
                    ${"firm/" + firmId + "/" + fname},
                    'image/png', 51200, ${fname},
                    ${tx.json({ doc_type: "progress_photo" })}, 'routed',
                    ${p.id}, ${photosFolder.id},
                    'image/png', 51200, ${sessionId})
            RETURNING id
          `;
          if (doc) {
            const [v] = await tx<{ id: string }[]>`
              INSERT INTO document_versions (firm_id, document_id, version_number, file_url,
                mime_type, file_size_bytes, is_current)
              VALUES (${firmId}, ${doc.id}, 1, ${"firm/" + firmId + "/" + fname},
                      'image/png', 51200, true)
              RETURNING id
            `;
            await tx`UPDATE documents SET current_version_id = ${v!.id} WHERE id = ${doc.id}`;
          }
        }
      }
    }
  });
}

// ─── 3H-A.2: realistic client-lifecycle seed ────────────────────────
//
// Per firm:
//   • Transition the [3C] Designer-owned project into handover phase
//     (which fires the DLP + 5 touchpoints generation hook).
//   • Mark one client tier='vip' tier_override=true (manual VIP).
//   • Inflate one client's LTV → auto-VIP path via refreshClientMetrics.
//   • 2 referral chains (ClientA → ClientB → ClientC).
//   • 1 active maintenance contract per firm with first visit completed.
//   • 2 upsell opportunities (one qualified, one proposed).
//   • 2 defects on the handover project (one fixed, one under_review).
//   • refreshClientMetrics for every client.
//   • refreshReferralCredits for the introducing clients.
async function seedClientLifecycleData(firmId: string) {
  // 1) Transition the [3C] designer-owned project to handover via the helper
  //    so the transitionPhase hook fires DLP + touchpoint generation.
  const { transitionPhase } = await import("../lib/db/queries/projects");
  const { recordReferral, refreshReferralCredits } = await import("../lib/clients/referrals");
  const { createContract, markVisitCompleted } = await import("../lib/clients/maintenance");
  const { createOpportunity, updateUpsellStatus } = await import("../lib/clients/upsells");
  const { raiseDefect, updateDefectStatus } = await import("../lib/clients/defects");
  const { refreshClientMetrics, updateClientTier } = await import("../lib/db/queries/client-lifecycle");

  // ── Walk project to handover so the hook fires ──
  let handoverProjectId: string | null = null;
  let designerId: string | null = null;
  await client.begin(async (tx) => {
    await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
    const [proj] = await tx<{ id: string; phase: string; ownerUserId: string | null }[]>`
      SELECT id, current_phase::text AS phase, owner_user_id AS "ownerUserId"
      FROM projects
      WHERE firm_id = ${firmId} AND name = '[3C] Designer-owned project'
      LIMIT 1
    `;
    if (proj) handoverProjectId = proj.id;
    const [d] = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE firm_id = ${firmId} AND role = 'designer' LIMIT 1
    `;
    if (d) designerId = d.id;
  });

  if (handoverProjectId && designerId) {
    // Fast-forward through phases that gate handover.
    const PHASES_TO_HANDOVER = [
      "tiling_flooring", "plumbing", "electrical", "painting", "finishing", "installation", "handover",
    ] as const;
    for (const phase of PHASES_TO_HANDOVER) {
      const r = await transitionPhase(
        firmId, handoverProjectId, phase, designerId,
        `[3H-A.2 seed] advancing to ${phase}`,
        // Override permits gate (some seed projects have blocking required_not_started permits).
        { reason: "[3H-A.2 seed] override permits gate for lifecycle demo" },
      );
      if (!r.ok && r.error !== "already_in_phase") {
        console.warn(`[seed:lifecycle] transition to ${phase} failed: ${r.error}`);
      }
    }
    // Wait for fire-and-forget hook to settle (small grace period).
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  // 2) Ensure we have ≥3 clients per firm: add VIP-demo + referral-chain clients
  //    so 3H-A.2 demos have data even though base seed only creates 2.
  await client.begin(async (tx) => {
    await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
    const extras: Array<{ name: string; email: string }> = [
      { name: "[3H-A.2] VIP demo client", email: "vip@example.sg" },
      { name: "[3H-A.2] Referral chain client", email: "ref@example.sg" },
    ];
    for (const ex of extras) {
      await tx`
        INSERT INTO clients (firm_id, name, email, pdpa_consent_at)
        SELECT ${firmId}, ${ex.name}, ${ex.email}, now()
         WHERE NOT EXISTS (
           SELECT 1 FROM clients WHERE firm_id = ${firmId} AND name = ${ex.name}
         )
      `;
    }
  });

  const clientIds: string[] = [];
  let vipDemoClientId: string | null = null;
  let referralChainClientId: string | null = null;
  await client.begin(async (tx) => {
    await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
    const rows = await tx<{ id: string; name: string }[]>`
      SELECT id, name FROM clients WHERE firm_id = ${firmId} ORDER BY created_at ASC
    `;
    for (const r of rows) {
      clientIds.push(r.id);
      if (r.name === "[3H-A.2] VIP demo client") vipDemoClientId = r.id;
      if (r.name === "[3H-A.2] Referral chain client") referralChainClientId = r.id;
    }
  });
  if (clientIds.length === 0) return;

  // Manual VIP: first client (Mr Tan).
  if (clientIds[0]) {
    await updateClientTier(firmId, clientIds[0], "vip", true, null);
  }

  // Auto-VIP via inflated LTV: synthesize a project + paid invoice for the
  // VIP demo client, then refreshClientMetrics computes tier='vip' (override=false).
  if (vipDemoClientId) {
    let demoProjectId: string | null = null;
    await client.begin(async (tx) => {
      await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
      const [existing] = await tx<{ id: string }[]>`
        SELECT id FROM projects WHERE firm_id = ${firmId}
          AND client_id = ${vipDemoClientId!}
          AND name = '[3H-A.2] VIP demo project' LIMIT 1
      `;
      if (existing) {
        demoProjectId = existing.id;
      } else {
        const [p] = await tx<{ id: string }[]>`
          INSERT INTO projects (firm_id, client_id, name, property_address, status,
                                current_phase, property_category, hdb_subtype, hdb_room_type,
                                budget_total_cents)
          VALUES (${firmId}, ${vipDemoClientId!}, '[3H-A.2] VIP demo project',
                  'Blk 1 VIP Way #15-15', 'completed', 'closed',
                  'condo'::property_category, 'not_applicable'::hdb_subtype,
                  'not_applicable'::hdb_room_type, 27250000)
          RETURNING id
        `;
        demoProjectId = p!.id;
      }
      if (demoProjectId) {
        await tx`
          INSERT INTO invoices (firm_id, project_id, type, amount_cents, gst_cents, total_cents, status, paid_at, paid_amount_cents)
          SELECT ${firmId}, ${demoProjectId}, 'final', 25000000, 2250000, 27250000, 'paid', now() - interval '10 days', 27250000
           WHERE NOT EXISTS (
             SELECT 1 FROM invoices WHERE firm_id = ${firmId}
               AND project_id = ${demoProjectId} AND amount_cents = 25000000
           )
        `;
      }
    });
    await refreshClientMetrics(firmId, vipDemoClientId);
  }

  // 3) Referral chain: clientIds[0] → vipDemoClientId → referralChainClientId.
  if (clientIds[0] && vipDemoClientId && referralChainClientId) {
    await client.begin(async (tx) => {
      await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
      // Reset any prior referral pointers so the chain is deterministic.
      await tx`
        UPDATE clients SET referred_by_client_id = NULL, referred_by_user_id = NULL
        WHERE firm_id = ${firmId} AND id IN (${vipDemoClientId!}, ${referralChainClientId!})
      `;
    });
    await recordReferral(firmId, vipDemoClientId, clientIds[0], designerId);
    await recordReferral(firmId, referralChainClientId, vipDemoClientId, designerId);
    await refreshReferralCredits(firmId, clientIds[0]);
    await refreshReferralCredits(firmId, vipDemoClientId);
  }

  // 4) Active maintenance contract on the first client with first visit completed.
  if (clientIds[0]) {
    // Idempotent guard: skip if a contract titled "Quarterly aircon servicing" already exists.
    let contractId: string | null = null;
    await client.begin(async (tx) => {
      await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
      const [existing] = await tx<{ id: string }[]>`
        SELECT id FROM maintenance_contracts
         WHERE firm_id = ${firmId} AND client_id = ${clientIds[0]!}
           AND notes = 'Quarterly aircon servicing'
         LIMIT 1
      `;
      if (existing) contractId = existing.id;
    });
    if (!contractId) {
      const todayIso = new Date().toISOString().slice(0, 10);
      const oneYr = new Date(); oneYr.setUTCFullYear(oneYr.getUTCFullYear() + 1);
      const r = await createContract(firmId, {
        clientId: clientIds[0],
        serviceType: "aircon_servicing",
        frequency: "quarterly",
        startDate: todayIso,
        endDate: oneYr.toISOString().slice(0, 10),
        annualValueCents: 60000,
        visitValueCents: 15000,
        notes: "Quarterly aircon servicing",
      }, designerId);
      if (r.ok) contractId = r.id;
    }
    // Mark the first visit completed (idempotent: skip if already completed).
    if (contractId) {
      let firstVisitId: string | null = null;
      await client.begin(async (tx) => {
        await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
        const [v] = await tx<{ id: string; visitStatus: string }[]>`
          SELECT id, visit_status AS "visitStatus" FROM maintenance_visits
           WHERE firm_id = ${firmId} AND contract_id = ${contractId!}
           ORDER BY scheduled_date ASC LIMIT 1
        `;
        if (v && v.visitStatus !== "completed") firstVisitId = v.id;
      });
      if (firstVisitId) {
        await markVisitCompleted(firmId, firstVisitId, designerId, {
          notes: "[3H-A.2 seed] First quarterly visit completed",
          generatesInvoice: false,
        });
      }
    }
  }

  // 5) Upsell opportunities: 2 per firm.
  if (clientIds[0]) {
    let opp1Id: string | null = null;
    let opp2Id: string | null = null;
    await client.begin(async (tx) => {
      await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
      const [e1] = await tx<{ id: string }[]>`
        SELECT id FROM upsell_opportunities
         WHERE firm_id = ${firmId} AND client_id = ${clientIds[0]!}
           AND title = '[3H-A.2] Master bedroom refresh' LIMIT 1
      `;
      if (e1) opp1Id = e1.id;
      const [e2] = await tx<{ id: string }[]>`
        SELECT id FROM upsell_opportunities
         WHERE firm_id = ${firmId} AND client_id = ${clientIds[0]!}
           AND title = '[3H-A.2] Smart home upgrade' LIMIT 1
      `;
      if (e2) opp2Id = e2.id;
    });
    if (!opp1Id) {
      const r = await createOpportunity(firmId, clientIds[0], "post_handover_review",
        "[3H-A.2] Master bedroom refresh",
        { description: "Refresh paint + new wardrobe", estimatedValueCents: 800000 },
        designerId);
      if (r.ok) opp1Id = r.id;
    }
    if (opp1Id) {
      // Walk to qualified.
      await updateUpsellStatus(firmId, opp1Id, "contacted", designerId);
      await updateUpsellStatus(firmId, opp1Id, "qualified", designerId);
    }
    if (!opp2Id) {
      const r = await createOpportunity(firmId, clientIds[0], "client_request",
        "[3H-A.2] Smart home upgrade",
        { description: "Lighting + thermostat automation", estimatedValueCents: 2500000 },
        designerId);
      if (r.ok) opp2Id = r.id;
    }
    if (opp2Id) {
      // Walk to proposed.
      await updateUpsellStatus(firmId, opp2Id, "contacted", designerId);
      await updateUpsellStatus(firmId, opp2Id, "qualified", designerId);
      await updateUpsellStatus(firmId, opp2Id, "proposed", designerId);
    }
  }

  // 6) Defects on the handover project: one 'fixed' (not closed), one 'under_review'.
  if (handoverProjectId) {
    let defectAId: string | null = null;
    let defectBId: string | null = null;
    await client.begin(async (tx) => {
      await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
      const [a] = await tx<{ id: string }[]>`
        SELECT id FROM defects
         WHERE firm_id = ${firmId} AND project_id = ${handoverProjectId!}
           AND title = '[3H-A.2] Bathroom door alignment' LIMIT 1
      `;
      if (a) defectAId = a.id;
      const [b] = await tx<{ id: string }[]>`
        SELECT id FROM defects
         WHERE firm_id = ${firmId} AND project_id = ${handoverProjectId!}
           AND title = '[3H-A.2] Living room paint blemish' LIMIT 1
      `;
      if (b) defectBId = b.id;
    });
    if (!defectAId) {
      const r = await raiseDefect(firmId, handoverProjectId,
        { userId: designerId, party: "client" },
        "minor", "[3H-A.2] Bathroom door alignment",
        "Master bathroom door catches frame at top corner.",
        { location: "master bath" });
      if (r.ok) defectAId = r.id;
    }
    if (defectAId) {
      // Walk to fixed.
      await updateDefectStatus(firmId, defectAId, "under_review", designerId);
      await updateDefectStatus(firmId, defectAId, "fix_scheduled", designerId);
      await updateDefectStatus(firmId, defectAId, "fixed", designerId);
    }
    if (!defectBId) {
      const r = await raiseDefect(firmId, handoverProjectId,
        { userId: designerId, party: "client" },
        "cosmetic", "[3H-A.2] Living room paint blemish",
        "Small paint splatter near skirting in living area.",
        { location: "living room" });
      if (r.ok) defectBId = r.id;
    }
    if (defectBId) {
      await updateDefectStatus(firmId, defectBId, "under_review", designerId);
    }
  }

  // 7) refreshClientMetrics for every client.
  for (const cid of clientIds) {
    await refreshClientMetrics(firmId, cid);
  }

  // 8) defect_attachments — RLS isolation test requires ≥1 row per firm.
  //    Wire one of the seeded defects to an existing document.
  await client.begin(async (tx) => {
    await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
    const [defectRow] = await tx<{ id: string }[]>`
      SELECT id FROM defects WHERE firm_id = ${firmId} LIMIT 1
    `;
    const [docRow] = await tx<{ id: string }[]>`
      SELECT id FROM documents WHERE firm_id = ${firmId} ORDER BY created_at ASC LIMIT 1
    `;
    if (defectRow && docRow) {
      await tx`
        INSERT INTO defect_attachments (firm_id, defect_id, document_id, caption)
        VALUES (${firmId}, ${defectRow.id}, ${docRow.id}, '[3H-A.2 seed] defect site photo')
        ON CONFLICT (firm_id, defect_id, document_id) DO NOTHING
      `;
    }
  });

  // ── Designer-owned execution-phase project (final-pass: seed an
  //    in-flight project so the designer's Today view has a
  //    "needs daily log" item. The [3C] project gets transitioned to
  //    handover above for DLP demo, so without this the assertion
  //    "designer sees ≥1 project needing daily log" fails. Idempotent
  //    on name. ──
  if (designerId) {
    await client.begin(async (tx) => {
      await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
      const [client0] = await tx<{ id: string }[]>`
        SELECT id FROM clients WHERE firm_id = ${firmId} ORDER BY created_at LIMIT 1
      `;
      if (client0) {
        await tx`
          INSERT INTO projects (firm_id, client_id, name, property_address, status,
                                current_phase, owner_user_id, property_category,
                                hdb_subtype, hdb_room_type)
          SELECT ${firmId}, ${client0.id},
                 '[exec] Designer in-flight project', 'Blk 99 Exec Ave', 'active',
                 'carpentry', ${designerId},
                 'condo'::property_category, 'not_applicable'::hdb_subtype, 'not_applicable'::hdb_room_type
          WHERE NOT EXISTS (
            SELECT 1 FROM projects
            WHERE firm_id = ${firmId} AND name = '[exec] Designer in-flight project'
          )
        `;
      }
    });
  }
}

import { pathToFileURL } from "node:url";
const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entry && import.meta.url === entry) {
  main()
    .catch((e) => { console.error(e); process.exit(1); })
    .finally(() => client.end());
}
