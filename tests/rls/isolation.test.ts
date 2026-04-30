import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { FIRM_A, FIRM_B, FIRM_SCOPED_TABLES, BESPOKE_RLS_TABLES } from "./fixtures";

/**
 * Multi-firm RLS isolation test.
 *
 * Preconditions: `pnpm db:migrate && pnpm db:seed` ran against the same
 * DATABASE_URL. Seed is deterministic and populates at least one row in
 * every firm-scoped table so every case in this file can assert over real
 * rows rather than empty tables.
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL must be set for RLS tests");

const sql = postgres(url, { max: 2, prepare: false });

type Row = Record<string, unknown>;

async function asFirm<T>(
  firmId: string | null,
  fn: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    // Neon's neondb_owner has BYPASSRLS. Switch to id_ops_app (NOBYPASSRLS)
    // so policies actually fire. SET LOCAL is reverted at COMMIT/ROLLBACK.
    await tx`SET LOCAL ROLE id_ops_app`;
    if (firmId === null) {
      await tx`SELECT set_config('app.firm_id', '', true)`;
    } else {
      await tx`SELECT set_config('app.firm_id', ${firmId}, true)`;
    }
    return fn(tx);
  }) as Promise<T>;
}

/** Raw-firm variant: lets us write any string to app.firm_id, including garbage. */
async function asRawFirmSetting<T>(
  raw: string,
  fn: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`SET LOCAL ROLE id_ops_app`;
    await tx`SELECT set_config('app.firm_id', ${raw}, true)`;
    return fn(tx);
  }) as Promise<T>;
}

async function count(tx: postgres.TransactionSql, table: string): Promise<number> {
  const rows = await tx.unsafe(`SELECT count(*)::int AS n FROM ${table}`);
  return (rows[0] as unknown as { n: number }).n;
}

async function countWhereFirm(
  tx: postgres.TransactionSql,
  table: string,
  firmId: string,
): Promise<number> {
  const rows = await tx.unsafe(
    `SELECT count(*)::int AS n FROM ${table} WHERE firm_id = '${firmId}'`,
  );
  return (rows[0] as unknown as { n: number }).n;
}

/**
 * Minimal valid INSERT column-list + values per firm-scoped table.
 * Each returns a SQL string that inserts a row with firm_id = :firmId and
 * every NOT-NULL column satisfied. Parent FKs are supplied as fresh random
 * UUIDs — for Case E (cross-firm INSERT), the RLS WITH CHECK fires before
 * FK validation in Postgres, so the random parent is never dereferenced.
 * If a future reorder makes the FK fire first, the test still asserts
 * "rejected" — see Case E's error matcher.
 */
function minimalInsert(table: string, firmId: string): string {
  const newUuid = "00000000-0000-0000-0000-000000000001";
  const rows: Record<string, string> = {
    users: `INSERT INTO users (firm_id, email, name) VALUES ('${firmId}', 'x-${Math.random()}@x.sg', 'x')`,
    clients: `INSERT INTO clients (firm_id, name) VALUES ('${firmId}', 'x')`,
    leads: `INSERT INTO leads (firm_id, raw_input) VALUES ('${firmId}', '{}'::jsonb)`,
    projects: `INSERT INTO projects (firm_id, client_id, name) VALUES ('${firmId}', '${newUuid}', 'x')`,
    material_items: `INSERT INTO material_items (firm_id, category, description, unit, unit_cost_cents) VALUES ('${firmId}', 'x', 'x', 'pc', 100)`,
    labor_rates: `INSERT INTO labor_rates (firm_id, trade, rate_cents, unit) VALUES ('${firmId}', 'x', 100, 'per_day')`,
    quotes: `INSERT INTO quotes (firm_id, project_id) VALUES ('${firmId}', '${newUuid}')`,
    quote_line_items: `INSERT INTO quote_line_items (firm_id, quote_id, position, category, description, qty, unit, unit_price_cents, total_cents) VALUES ('${firmId}', '${newUuid}', 1, 'x', 'x', 1, 'pc', 100, 100)`,
    contracts: `INSERT INTO contracts (firm_id, quote_id) VALUES ('${firmId}', '${newUuid}')`,
    invoices: `INSERT INTO invoices (firm_id, project_id, type, amount_cents, gst_cents, total_cents) VALUES ('${firmId}', '${newUuid}', 'deposit', 100, 10, 110)`,
    client_portal_events: `INSERT INTO client_portal_events (firm_id, quote_id, event_type) VALUES ('${firmId}', '${newUuid}', 'viewed')`,
    memory_chunks: `INSERT INTO memory_chunks (firm_id, source_type, source_id, content) VALUES ('${firmId}', 'quote', '${newUuid}', 'x')`,
    agent_runs: `INSERT INTO agent_runs (firm_id, agent_name, input) VALUES ('${firmId}', 'x', '{}'::jsonb)`,
    vendors: `INSERT INTO vendors (firm_id, name) VALUES ('${firmId}', 'x')`,
    purchase_orders: `INSERT INTO purchase_orders (firm_id, project_id, vendor_id) VALUES ('${firmId}', '${newUuid}', '${newUuid}')`,
    po_line_items: `INSERT INTO po_line_items (firm_id, po_id, description, qty, unit, unit_price_cents, total_cents) VALUES ('${firmId}', '${newUuid}', 'x', 1, 'pc', 100, 100)`,
    goods_received_notes: `INSERT INTO goods_received_notes (firm_id, po_id) VALUES ('${firmId}', '${newUuid}')`,
    grn_line_items: `INSERT INTO grn_line_items (firm_id, grn_id, po_line_id, qty_received) VALUES ('${firmId}', '${newUuid}', '${newUuid}', 1)`,
    supplier_invoices: `INSERT INTO supplier_invoices (firm_id, vendor_id, invoice_number, invoice_date, total_cents) VALUES ('${firmId}', '${newUuid}', 'INV-${Math.random()}', '2026-04-01', 100)`,
    supplier_invoice_line_items: `INSERT INTO supplier_invoice_line_items (firm_id, supplier_invoice_id, description, qty, unit, unit_price_cents, total_cents) VALUES ('${firmId}', '${newUuid}', 'x', 1, 'pc', 100, 100)`,
    payment_runs: `INSERT INTO payment_runs (firm_id, scheduled_for) VALUES ('${firmId}', now())`,
    payment_run_items: `INSERT INTO payment_run_items (firm_id, payment_run_id, supplier_invoice_id, amount_cents) VALUES ('${firmId}', '${newUuid}', '${newUuid}', 100)`,
    ingestion_sources: `INSERT INTO ingestion_sources (firm_id, channel_type) VALUES ('${firmId}', 'email')`,
    documents: `INSERT INTO documents (firm_id, source_channel, storage_path) VALUES ('${firmId}', 'upload', '/tmp/x')`,
    events: `INSERT INTO events (firm_id, name) VALUES ('${firmId}', 'x')`,
    integrations: `INSERT INTO integrations (firm_id, provider) VALUES ('${firmId}', 'xero')`,
    sync_runs: `INSERT INTO sync_runs (firm_id, integration_id) VALUES ('${firmId}', '${newUuid}')`,
    metrics_snapshots: `INSERT INTO metrics_snapshots (firm_id, metric_key, period_type, period_start, period_end, value) VALUES ('${firmId}', 'x', 'daily', now(), now(), '{}'::jsonb)`,
    report_runs: `INSERT INTO report_runs (firm_id, definition_id) VALUES ('${firmId}', '${newUuid}')`,
    firm_contract_templates: `INSERT INTO firm_contract_templates (firm_id, version, content_md) VALUES ('${firmId}', 'verify-${Math.random()}', 'x')`,
    comms_messages: `INSERT INTO comms_messages (firm_id, client_id, direction, channel, body) VALUES ('${firmId}', '${newUuid}', 'outbound', 'phone_note', 'x')`,
    subcontractors: `INSERT INTO subcontractors (firm_id, name) VALUES ('${firmId}', 'rls-${Math.random()}')`,
    subcontractor_workers: `INSERT INTO subcontractor_workers (firm_id, subcontractor_id, name) VALUES ('${firmId}', '${newUuid}', 'rls-worker')`,
    subcontractor_rate_cards: `INSERT INTO subcontractor_rate_cards (firm_id, subcontractor_id, trade, unit, rate_cents) VALUES ('${firmId}', '${newUuid}', 'painting', 'sqft', 100)`,
    subcontractor_project_assignments: `INSERT INTO subcontractor_project_assignments (firm_id, subcontractor_id, project_id, trade) VALUES ('${firmId}', '${newUuid}', '${newUuid}', 'painting')`,
    subcontractor_availability: `INSERT INTO subcontractor_availability (firm_id, subcontractor_id, start_date, end_date, kind) VALUES ('${firmId}', '${newUuid}', '2026-04-01', '2026-04-02', 'available')`,
    subcontractor_compliance_docs: `INSERT INTO subcontractor_compliance_docs (firm_id, subcontractor_id, doc_type) VALUES ('${firmId}', '${newUuid}', 'bizfile')`,
    subcontractor_ratings: `INSERT INTO subcontractor_ratings (firm_id, subcontractor_id, assignment_id, rating) VALUES ('${firmId}', '${newUuid}', '${newUuid}', 4)`,
    casetrust_disputes: `INSERT INTO casetrust_disputes (firm_id, project_id, client_id, title, description) VALUES ('${firmId}', '${newUuid}', '${newUuid}', 'rls-${Math.random()}', 'rls')`,
    dispute_events: `INSERT INTO dispute_events (firm_id, dispute_id, event_type) VALUES ('${firmId}', '${newUuid}', 'dispute.note_added')`,
    deposit_protections: `INSERT INTO deposit_protections (firm_id, project_id, total_deposit_cents) VALUES ('${firmId}', '${newUuid}', 100)`,
    deposit_release_milestones: `INSERT INTO deposit_release_milestones (firm_id, deposit_protection_id, milestone_id, release_pct_bps) VALUES ('${firmId}', '${newUuid}', '${newUuid}', 1000)`,
    workplace_incidents: `INSERT INTO workplace_incidents (firm_id, project_id, severity, title, description) VALUES ('${firmId}', '${newUuid}', 'minor', 'rls-${Math.random()}', 'rls')`,
    document_folders: `INSERT INTO document_folders (firm_id, name) VALUES ('${firmId}', 'rls-${Math.random()}')`,
    document_versions: `INSERT INTO document_versions (firm_id, document_id, version_number, file_url) VALUES ('${firmId}', '${newUuid}', 1, '/tmp/x')`,
    client_touchpoints: `INSERT INTO client_touchpoints (firm_id, client_id, due_at, title) VALUES ('${firmId}', '${newUuid}', now() + interval '30 days', 'rls-${Math.random()}')`,
    dlp_records: `INSERT INTO dlp_records (firm_id, project_id, client_id, start_date, end_date) VALUES ('${firmId}', '${newUuid}', '${newUuid}', '2026-04-01', '2027-04-01')`,
    defects: `INSERT INTO defects (firm_id, project_id, title, description) VALUES ('${firmId}', '${newUuid}', 'rls-${Math.random()}', 'rls')`,
    maintenance_contracts: `INSERT INTO maintenance_contracts (firm_id, client_id, start_date, end_date) VALUES ('${firmId}', '${newUuid}', '2026-04-01', '2027-04-01')`,
    maintenance_visits: `INSERT INTO maintenance_visits (firm_id, contract_id, scheduled_date) VALUES ('${firmId}', '${newUuid}', '2026-05-01')`,
    upsell_opportunities: `INSERT INTO upsell_opportunities (firm_id, client_id, title) VALUES ('${firmId}', '${newUuid}', 'rls-${Math.random()}')`,
  };
  const stmt = rows[table];
  if (!stmt) throw new Error(`minimalInsert: no template for ${table}`);
  return stmt;
}

beforeAll(async () => {
  const [aVisible] = await asFirm(FIRM_A, (tx) =>
    tx<{ n: number }[]>`SELECT count(*)::int AS n FROM firms WHERE id = ${FIRM_A}`,
  );
  const [bVisible] = await asFirm(FIRM_B, (tx) =>
    tx<{ n: number }[]>`SELECT count(*)::int AS n FROM firms WHERE id = ${FIRM_B}`,
  );
  if (aVisible!.n !== 1 || bVisible!.n !== 1) {
    throw new Error("Seed missing. Run `pnpm db:migrate && pnpm db:seed` first.");
  }
});

afterAll(async () => {
  await sql.end();
});

describe("RLS isolation — FORCE + current_firm_id()", () => {
  // -------------------------------------------------------------------------
  // Case 0: no GUC set
  // -------------------------------------------------------------------------
  it("Case 0a: no GUC → every firm-scoped table returns 0 rows on SELECT", async () => {
    await asFirm(null, async (tx) => {
      expect(await count(tx, "firms")).toBe(0);
      for (const t of FIRM_SCOPED_TABLES) {
        expect(await count(tx, t), `${t} leaked with NULL GUC`).toBe(0);
      }
    });
  });

  it("Case 0b: no GUC → INSERT into any firm-scoped table is rejected", async () => {
    for (const t of FIRM_SCOPED_TABLES) {
      // We insert with firm_id = FIRM_A (a real firm). RLS WITH CHECK:
      // new_row.firm_id = current_firm_id() = NULL → FALSE → reject.
      await expect(
        asFirm(null, async (tx) => {
          await tx.unsafe(minimalInsert(t, FIRM_A));
        }),
        `${t}: INSERT should be rejected when no firm GUC is set`,
      ).rejects.toThrow();
    }
  });

  it("Case 0c: no GUC → UPDATE affects 0 rows (nothing is visible to update)", async () => {
    await asFirm(null, async (tx) => {
      for (const t of FIRM_SCOPED_TABLES) {
        const res = await tx.unsafe(
          `UPDATE ${t} SET firm_id = firm_id WHERE true RETURNING id`,
        );
        expect((res as unknown as Row[]).length, `${t}: UPDATE touched rows with NULL GUC`).toBe(0);
      }
    });
  });

  it("Case 0d: no GUC → DELETE affects 0 rows", async () => {
    await asFirm(null, async (tx) => {
      for (const t of FIRM_SCOPED_TABLES) {
        const res = await tx.unsafe(`DELETE FROM ${t} WHERE true RETURNING id`);
        expect((res as unknown as Row[]).length, `${t}: DELETE touched rows with NULL GUC`).toBe(0);
      }
    });
  });

  // -------------------------------------------------------------------------
  // Case A/B: firm-scoped visibility
  // -------------------------------------------------------------------------
  it("Case A: GUC = FIRM_A → sees only Firm A rows across every table", async () => {
    await asFirm(FIRM_A, async (tx) => {
      const firmsSeen = await tx<{ id: string }[]>`SELECT id FROM firms`;
      expect(firmsSeen.map((r) => r.id)).toEqual([FIRM_A]);

      for (const t of FIRM_SCOPED_TABLES) {
        expect(await countWhereFirm(tx, t, FIRM_B), `${t} leaked Firm B rows`).toBe(0);
        const rows = await tx.unsafe(
          `SELECT count(*)::int AS n FROM ${t} WHERE firm_id <> '${FIRM_A}'`,
        );
        expect((rows[0] as unknown as { n: number }).n, `${t} visible non-A row`).toBe(0);
      }
    });
  });

  it("Case B: GUC = FIRM_B → sees only Firm B rows across every table", async () => {
    await asFirm(FIRM_B, async (tx) => {
      const firmsSeen = await tx<{ id: string }[]>`SELECT id FROM firms`;
      expect(firmsSeen.map((r) => r.id)).toEqual([FIRM_B]);

      for (const t of FIRM_SCOPED_TABLES) {
        expect(await countWhereFirm(tx, t, FIRM_A), `${t} leaked Firm A rows`).toBe(0);
      }
    });
  });

  // -------------------------------------------------------------------------
  // Case C/D: cross-firm UPDATE / DELETE by PK is silent-zero
  // -------------------------------------------------------------------------
  it("Case C: as FIRM_A, UPDATE by PK across every table touches 0 FIRM_B rows", async () => {
    const bRows: Record<string, string[]> = {};
    await asFirm(FIRM_B, async (tx) => {
      for (const t of FIRM_SCOPED_TABLES) {
        const rows = await tx.unsafe(`SELECT id FROM ${t}`);
        bRows[t] = (rows as unknown as { id: string }[]).map((r) => r.id);
      }
    });

    await asFirm(FIRM_A, async (tx) => {
      for (const t of FIRM_SCOPED_TABLES) {
        const ids = bRows[t] ?? [];
        if (ids.length === 0) continue;
        const idList = ids.map((i) => `'${i}'`).join(",");
        const col = ["client_portal_events", "memory_chunks", "agent_runs", "events", "sync_runs", "metrics_snapshots", "report_runs", "firm_contract_templates", "dispute_events", "document_versions"].includes(t)
          ? "firm_id"
          : "updated_at";
        const assignment = col === "firm_id"
          ? `firm_id = firm_id`
          : `updated_at = now()`;
        const res = await tx.unsafe(
          `UPDATE ${t} SET ${assignment} WHERE id IN (${idList}) RETURNING id`,
        );
        expect((res as unknown as Row[]).length, `${t}: cross-firm UPDATE touched rows`).toBe(0);
      }
    });
  });

  it("Case D: as FIRM_A, DELETE by PK across every table touches 0 FIRM_B rows", async () => {
    const bRows: Record<string, string[]> = {};
    await asFirm(FIRM_B, async (tx) => {
      for (const t of FIRM_SCOPED_TABLES) {
        const rows = await tx.unsafe(`SELECT id FROM ${t}`);
        bRows[t] = (rows as unknown as { id: string }[]).map((r) => r.id);
      }
    });

    await asFirm(FIRM_A, async (tx) => {
      for (const t of FIRM_SCOPED_TABLES) {
        const ids = bRows[t] ?? [];
        if (ids.length === 0) continue;
        const idList = ids.map((i) => `'${i}'`).join(",");
        const res = await tx.unsafe(`DELETE FROM ${t} WHERE id IN (${idList}) RETURNING id`);
        expect((res as unknown as Row[]).length, `${t}: cross-firm DELETE touched rows`).toBe(0);
      }
    });

    await asFirm(FIRM_B, async (tx) => {
      for (const t of FIRM_SCOPED_TABLES) {
        const n = await count(tx, t);
        expect(n, `${t}: rows disappeared for Firm B`).toBe(bRows[t]!.length);
      }
    });
  });

  // -------------------------------------------------------------------------
  // Case E: cross-firm INSERT rejected — looped across EVERY firm-scoped table
  // -------------------------------------------------------------------------
  it("Case E: as FIRM_A, INSERT with firm_id = FIRM_B is rejected on every firm-scoped table", async () => {
    for (const t of FIRM_SCOPED_TABLES) {
      await expect(
        asFirm(FIRM_A, async (tx) => {
          await tx.unsafe(minimalInsert(t, FIRM_B));
        }),
        `${t}: cross-firm INSERT should be rejected`,
      ).rejects.toThrow();
    }
  });

  // -------------------------------------------------------------------------
  // Case F: own-row firm_id mutation rejected — looped, with per-table setup
  // -------------------------------------------------------------------------
  it("Case F: as FIRM_A, UPDATE own row's firm_id → FIRM_B is rejected on every firm-scoped table", async () => {
    for (const t of FIRM_SCOPED_TABLES) {
      const hasOwnRow = await asFirm(FIRM_A, (tx) => countWhereFirm(tx, t, FIRM_A));
      if (hasOwnRow === 0) {
        // Seed should cover every table — fail loudly if not.
        throw new Error(`${t}: no Firm A rows exist; seed is incomplete.`);
      }
      await expect(
        asFirm(FIRM_A, async (tx) => {
          await tx.unsafe(`UPDATE ${t} SET firm_id = '${FIRM_B}' WHERE firm_id = '${FIRM_A}'`);
        }),
        `${t}: own-row firm_id mutation should be rejected`,
      ).rejects.toThrow(/row-level security|violates row-level security/i);
    }
  });

  // -------------------------------------------------------------------------
  // Case G: firms table own-policy
  // -------------------------------------------------------------------------
  it("Case G: firms own-policy — FIRM_A cannot UPDATE FIRM_B's firms row", async () => {
    await asFirm(FIRM_A, async (tx) => {
      const res = await tx.unsafe(
        `UPDATE firms SET name = 'pwned' WHERE id = '${FIRM_B}' RETURNING id`,
      );
      expect((res as unknown as Row[]).length).toBe(0);
    });
    await asFirm(FIRM_B, async (tx) => {
      const [row] = await tx<{ name: string }[]>`SELECT name FROM firms WHERE id = ${FIRM_B}`;
      expect(row!.name).not.toBe("pwned");
    });
  });

  // -------------------------------------------------------------------------
  // Case H: composite-FK prevents cross-firm parent references (the 0002 fix)
  // -------------------------------------------------------------------------
  it("Case H: FIRM_A INSERT into po_line_items with FIRM_A firm_id but FIRM_B's po_id fails on FK", async () => {
    const [firmBPo] = await asFirm(FIRM_B, (tx) =>
      tx<{ id: string }[]>`SELECT id FROM purchase_orders WHERE firm_id = ${FIRM_B} LIMIT 1`,
    );
    expect(firmBPo!.id, "seed must insert a purchase_order for Firm B").toBeTruthy();

    await expect(
      asFirm(FIRM_A, async (tx) => {
        await tx`
          INSERT INTO po_line_items (firm_id, po_id, description, qty, unit, unit_price_cents, total_cents)
          VALUES (${FIRM_A}, ${firmBPo!.id}, 'cross-firm child', 1, 'pc', 100, 100)
        `;
      }),
    ).rejects.toThrow(/foreign key|violates foreign key/i);
  });

  // -------------------------------------------------------------------------
  // current_firm_id() robustness: malformed UUID → NULL, never throw
  // -------------------------------------------------------------------------
  it("current_firm_id(): malformed app.firm_id → NULL → zero rows, no exception", async () => {
    await asRawFirmSetting("not-a-uuid", async (tx) => {
      const firms = await count(tx, "firms");
      expect(firms).toBe(0);
      for (const t of FIRM_SCOPED_TABLES) {
        expect(await count(tx, t), `${t} leaked under malformed GUC`).toBe(0);
      }
    });
    // And an empty-string edge case:
    await asRawFirmSetting("", async (tx) => {
      expect(await count(tx, "firms")).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // Bespoke: report_definitions (nullable firm_id)
  //
  // Covered: (ii) read own; (iii) cannot read other's; (iv) cannot write NULL
  //          firm_id; (v) cannot write with other firm_id.
  // Not covered: (i) Firm A reading GLOBAL templates (firm_id IS NULL).
  //          Deferred — requires an admin/BYPASSRLS role to seed a global,
  //          which is a Phase 2 artifact. scripts/audit-phase1.ts surfaces
  //          this deferral in every run.
  // -------------------------------------------------------------------------
  it("Bespoke: report_definitions — own read, cross-tenant denied, NULL/other inserts rejected", async () => {
    const [ownDef] = await asFirm(FIRM_A, (tx) =>
      tx<{ id: string }[]>`
        INSERT INTO report_definitions (firm_id, name, spec)
        VALUES (${FIRM_A}, 'case-c-ii', ${tx.json({ v: 1 })})
        RETURNING id
      `,
    );
    expect(ownDef!.id).toBeTruthy();

    const byA = await asFirm(FIRM_A, (tx) =>
      tx<{ id: string }[]>`SELECT id FROM report_definitions WHERE id = ${ownDef!.id}`,
    );
    expect(byA.length).toBe(1);

    const byB = await asFirm(FIRM_B, (tx) =>
      tx<{ id: string }[]>`SELECT id FROM report_definitions WHERE id = ${ownDef!.id}`,
    );
    expect(byB.length).toBe(0);

    await expect(
      asFirm(FIRM_A, async (tx) => {
        await tx`INSERT INTO report_definitions (firm_id, name, spec)
                 VALUES (NULL, 'should-fail', ${tx.json({})})`;
      }),
    ).rejects.toThrow(/row-level security|violates row-level security/i);

    await expect(
      asFirm(FIRM_A, async (tx) => {
        await tx`INSERT INTO report_definitions (firm_id, name, spec)
                 VALUES (${FIRM_B}, 'cross-firm', ${tx.json({})})`;
      }),
    ).rejects.toThrow(/row-level security|violates row-level security/i);

    await asFirm(FIRM_A, async (tx) => {
      await tx`DELETE FROM report_definitions WHERE id = ${ownDef!.id}`;
    });

    expect(BESPOKE_RLS_TABLES).toContain("report_definitions");
  });

  // TODO(phase2): add Case C-i — Firm A reads a global report_definitions
  // row (firm_id IS NULL). Requires an admin role with BYPASSRLS to seed
  // the global; deferred until Phase 2.
});

// ─── Slice 3E: Per-table cross-firm SELECT denial ───────────────────────
//
// Each new subcontractor table gets its own focused case. The Cases A/B/C/E/F
// loops above already iterate over these tables, but the spec calls for
// dedicated per-table assertions so a regression on a single table is
// pinpoint-flagged in the test output rather than buried inside a loop.
const SUBCONTRACTOR_TABLES = [
  "subcontractors",
  "subcontractor_workers",
  "subcontractor_rate_cards",
  "subcontractor_project_assignments",
  "subcontractor_availability",
  "subcontractor_compliance_docs",
  "subcontractor_ratings",
] as const;

describe("RLS isolation — slice 3E subcontractor tables", () => {
  for (const t of SUBCONTRACTOR_TABLES) {
    it(`${t}: Firm B cannot SELECT Firm A rows by direct PK lookup`, async () => {
      const aIds = await asFirm(FIRM_A, async (tx) => {
        const rows = await tx.unsafe(`SELECT id FROM ${t} LIMIT 5`);
        return (rows as unknown as { id: string }[]).map((r) => r.id);
      });
      // subcontractor_metrics has a composite PK (no `id`) — covered separately.
      expect(aIds.length, `${t}: seed must populate at least 1 Firm A row`).toBeGreaterThanOrEqual(1);
      const seen = await asFirm(FIRM_B, async (tx) => {
        const idList = aIds.map((i) => `'${i}'`).join(",");
        const rows = await tx.unsafe(`SELECT count(*)::int AS n FROM ${t} WHERE id IN (${idList})`);
        return (rows[0] as unknown as { n: number }).n;
      });
      expect(seen, `${t}: Firm B leaked Firm A rows`).toBe(0);
    });
  }

  it("subcontractor_metrics: Firm B cannot SELECT Firm A composite-PK rows", async () => {
    const aRows = await asFirm(FIRM_A, async (tx) =>
      tx.unsafe(`SELECT subcontractor_id FROM subcontractor_metrics LIMIT 5`),
    ) as unknown as { subcontractor_id: string }[];
    expect(aRows.length).toBeGreaterThanOrEqual(1);
    const seen = await asFirm(FIRM_B, async (tx) => {
      const idList = aRows.map((r) => `'${r.subcontractor_id}'`).join(",");
      const rows = await tx.unsafe(
        `SELECT count(*)::int AS n FROM subcontractor_metrics WHERE subcontractor_id IN (${idList})`,
      );
      return (rows[0] as unknown as { n: number }).n;
    });
    expect(seen).toBe(0);
  });
});

// ─── Slice 3D.2-A: per-table cross-firm SELECT denial ─────────────────────
const CASETRUST_TABLES = [
  "casetrust_disputes",
  "dispute_events",
  "deposit_protections",
  "deposit_release_milestones",
  "workplace_incidents",
] as const;

describe("RLS isolation — slice 3D.2-A CaseTrust + MOM + safety tables", () => {
  for (const t of CASETRUST_TABLES) {
    it(`${t}: Firm B cannot SELECT Firm A rows by direct PK lookup`, async () => {
      const aIds = await asFirm(FIRM_A, async (tx) => {
        const rows = await tx.unsafe(`SELECT id FROM ${t} LIMIT 5`);
        return (rows as unknown as { id: string }[]).map((r) => r.id);
      });
      expect(aIds.length, `${t}: seed must populate at least 1 Firm A row`).toBeGreaterThanOrEqual(1);
      const seen = await asFirm(FIRM_B, async (tx) => {
        const idList = aIds.map((i) => `'${i}'`).join(",");
        const rows = await tx.unsafe(`SELECT count(*)::int AS n FROM ${t} WHERE id IN (${idList})`);
        return (rows[0] as unknown as { n: number }).n;
      });
      expect(seen, `${t}: Firm B leaked Firm A rows`).toBe(0);
    });
  }

  // ─── Slice 3G Part B: financial intelligence snapshots ────────────────
  // 5 composite-PK tables — keyed by firm_id + (project_id|vendor_id|sub_id|client_id|nothing).
  // Pattern: pick a key Firm A wrote, attempt SELECT under FIRM_B GUC, expect 0 rows.
  for (const [table, keyCol] of [
    ["project_financial_metrics", "project_id"],
    ["vendor_concentration", "vendor_id"],
    ["subcontractor_concentration", "subcontractor_id"],
    ["ar_aging_per_client", "client_id"],
  ] as const) {
    it(`${table}: Firm B cannot SELECT Firm A composite-PK rows`, async () => {
      const aRows = await asFirm(FIRM_A, async (tx) =>
        tx.unsafe(`SELECT ${keyCol} FROM ${table} LIMIT 5`),
      ) as unknown as Array<Record<string, string>>;
      expect(aRows.length, `${table}: seed must populate >= 1 Firm A row`).toBeGreaterThanOrEqual(1);
      const seen = await asFirm(FIRM_B, async (tx) => {
        const idList = aRows.map((r) => `'${r[keyCol]}'`).join(",");
        const rows = await tx.unsafe(
          `SELECT count(*)::int AS n FROM ${table} WHERE ${keyCol} IN (${idList})`,
        );
        return (rows[0] as unknown as { n: number }).n;
      });
      expect(seen, `${table}: Firm B leaked Firm A row`).toBe(0);
    });
  }

  it("cashflow_forecasts: Firm B cannot SELECT Firm A's row by firm_id", async () => {
    // cashflow_forecasts PK is firm_id alone.
    const aFirmExists = await asFirm(FIRM_A, async (tx) => {
      const r = await tx.unsafe(`SELECT firm_id FROM cashflow_forecasts LIMIT 1`);
      return (r as unknown as { firm_id: string }[]).length;
    });
    expect(aFirmExists, "seed must populate Firm A cashflow_forecast").toBeGreaterThanOrEqual(1);
    const seen = await asFirm(FIRM_B, async (tx) => {
      const r = await tx.unsafe(`SELECT count(*)::int AS n FROM cashflow_forecasts WHERE firm_id = '${FIRM_A}'`);
      return (r[0] as unknown as { n: number }).n;
    });
    expect(seen).toBe(0);
  });

  // ─── Slice 3F-A: File UX foundation per-table denial ───────────────
  for (const t of ["document_folders", "document_versions"] as const) {
    it(`${t}: Firm B cannot SELECT Firm A rows by direct PK lookup`, async () => {
      const aIds = await asFirm(FIRM_A, async (tx) => {
        const rows = await tx.unsafe(`SELECT id FROM ${t} LIMIT 5`);
        return (rows as unknown as { id: string }[]).map((r) => r.id);
      });
      expect(aIds.length, `${t}: seed must populate at least 1 Firm A row`).toBeGreaterThanOrEqual(1);
      const seen = await asFirm(FIRM_B, async (tx) => {
        const idList = aIds.map((i) => `'${i}'`).join(",");
        const rows = await tx.unsafe(`SELECT count(*)::int AS n FROM ${t} WHERE id IN (${idList})`);
        return (rows[0] as unknown as { n: number }).n;
      });
      expect(seen, `${t}: Firm B leaked Firm A rows`).toBe(0);
    });
  }

  // ─── Slice 3H-A: Client lifecycle foundation per-table denial ────
  for (const t of [
    "client_touchpoints", "dlp_records", "defects",
    "maintenance_contracts", "maintenance_visits", "upsell_opportunities",
  ] as const) {
    it(`${t}: Firm B cannot SELECT Firm A rows by direct PK lookup`, async () => {
      const aIds = await asFirm(FIRM_A, async (tx) => {
        const rows = await tx.unsafe(`SELECT id FROM ${t} LIMIT 5`);
        return (rows as unknown as { id: string }[]).map((r) => r.id);
      });
      expect(aIds.length, `${t}: seed must populate at least 1 Firm A row`).toBeGreaterThanOrEqual(1);
      const seen = await asFirm(FIRM_B, async (tx) => {
        const idList = aIds.map((i) => `'${i}'`).join(",");
        const rows = await tx.unsafe(`SELECT count(*)::int AS n FROM ${t} WHERE id IN (${idList})`);
        return (rows[0] as unknown as { n: number }).n;
      });
      expect(seen, `${t}: Firm B leaked Firm A rows`).toBe(0);
    });
  }

  it("defect_attachments: Firm B cannot SELECT Firm A composite-PK rows", async () => {
    const aRows = await asFirm(FIRM_A, async (tx) =>
      tx.unsafe(`SELECT defect_id, document_id FROM defect_attachments LIMIT 5`),
    ) as unknown as { defect_id: string; document_id: string }[];
    expect(aRows.length, "seed must populate >= 1 Firm A defect_attachment").toBeGreaterThanOrEqual(1);
    const seen = await asFirm(FIRM_B, async (tx) => {
      const conds = aRows.map((r) =>
        `(defect_id = '${r.defect_id}' AND document_id = '${r.document_id}')`).join(" OR ");
      const rows = await tx.unsafe(
        `SELECT count(*)::int AS n FROM defect_attachments WHERE ${conds}`,
      );
      return (rows[0] as unknown as { n: number }).n;
    });
    expect(seen).toBe(0);
  });

  it("referral_credits: Firm B cannot SELECT Firm A composite-PK rows", async () => {
    const aRows = await asFirm(FIRM_A, async (tx) =>
      tx.unsafe(`SELECT introducing_client_id, referred_client_id FROM referral_credits LIMIT 5`),
    ) as unknown as { introducing_client_id: string; referred_client_id: string }[];
    expect(aRows.length, "seed must populate >= 1 Firm A referral_credit").toBeGreaterThanOrEqual(1);
    const seen = await asFirm(FIRM_B, async (tx) => {
      const conds = aRows.map((r) =>
        `(introducing_client_id = '${r.introducing_client_id}' AND referred_client_id = '${r.referred_client_id}')`).join(" OR ");
      const rows = await tx.unsafe(
        `SELECT count(*)::int AS n FROM referral_credits WHERE ${conds}`,
      );
      return (rows[0] as unknown as { n: number }).n;
    });
    expect(seen).toBe(0);
  });

  it("incident_attachments: Firm B cannot SELECT Firm A composite-PK rows", async () => {
    const aRows = await asFirm(FIRM_A, async (tx) =>
      tx.unsafe(`SELECT incident_id, document_id FROM incident_attachments LIMIT 5`),
    ) as unknown as { incident_id: string; document_id: string }[];
    expect(aRows.length, "seed must populate >= 1 Firm A incident_attachment").toBeGreaterThanOrEqual(1);
    const seen = await asFirm(FIRM_B, async (tx) => {
      const conds = aRows.map((r) =>
        `(incident_id = '${r.incident_id}' AND document_id = '${r.document_id}')`).join(" OR ");
      const rows = await tx.unsafe(
        `SELECT count(*)::int AS n FROM incident_attachments WHERE ${conds}`,
      );
      return (rows[0] as unknown as { n: number }).n;
    });
    expect(seen).toBe(0);
  });
});
