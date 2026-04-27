/**
 * verify-composite-fk.ts
 *
 * Runtime check that migration 0016 (composite-FK deletion fix) actually
 * does what it says: deleting a parent row whose composite (col, firm_id)
 * FK points back at it should NULL only the optional child column,
 * leaving firm_id intact and preserving the row. The exception is
 * comms_messages.project_id, which is now CASCADE.
 *
 * Strategy: 5 representative FKs, each in its own transaction with an
 * explicit ROLLBACK at the end so the seed row inventory is untouched.
 * Direct postgres client (admin) — this script is a schema gate, not
 * an RLS gate.
 *
 * Preconditions: pnpm db:migrate && pnpm db:seed.
 */

import "dotenv/config";
import postgres from "postgres";

const url = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const FIRM_A = "11111111-1111-1111-1111-111111111111";
const sql = postgres(url, { max: 1, prepare: false });

const failures: string[] = [];
function check(cond: unknown, msg: string) {
  if (cond) console.log(`  PASS  ${msg}`);
  else { failures.push(msg); console.log(`  FAIL  ${msg}`); }
}

const ROLLBACK = new Error("__rollback__");

/**
 * Run `fn` in a transaction that always rolls back, so seed data is
 * untouched. fn's return value is captured before rollback so assertions
 * can run afterward.
 */
async function inRollback<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  let captured: T;
  try {
    await sql.begin(async (tx) => {
      captured = await fn(tx);
      throw ROLLBACK;
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
  return captured!;
}

async function pickClientId(): Promise<string> {
  const [r] = await sql<{ id: string }[]>`SELECT id FROM clients WHERE firm_id = ${FIRM_A} LIMIT 1`;
  if (!r) throw new Error("no clients seeded for FIRM_A");
  return r.id;
}

async function main() {
  console.log("=== verify-composite-fk: 5 representative FKs ===\n");

  // -------------------------------------------------------------------
  // 1. leads.assigned_to → users  (SET NULL on column only)
  // -------------------------------------------------------------------
  console.log("[1] leads.assigned_to → users  (SET NULL on column only)");
  await inRollback(async (tx) => {
    const [u] = await tx<{ id: string }[]>`
      INSERT INTO users (firm_id, email, name, role)
      VALUES (${FIRM_A}, ${"verifyfk+u1+" + Date.now() + "@x.sg"}, 'fk-test-u', 'designer')
      RETURNING id`;
    const [lead] = await tx<{ id: string }[]>`
      INSERT INTO leads (firm_id, source, raw_input, assigned_to, pdpa_consent_at)
      VALUES (${FIRM_A}, 'web', '{}'::jsonb, ${u!.id}, now())
      RETURNING id`;
    await tx`DELETE FROM users WHERE id = ${u!.id}`;
    const [after] = await tx<{ id: string; firm_id: string; assigned_to: string | null }[]>`
      SELECT id, firm_id, assigned_to FROM leads WHERE id = ${lead!.id}`;
    check(after, "lead row still exists after user delete");
    check(after?.firm_id === FIRM_A, `lead.firm_id intact (got ${after?.firm_id})`);
    check(after?.assigned_to === null, `lead.assigned_to is NULL (got ${after?.assigned_to})`);
  });

  // -------------------------------------------------------------------
  // 2. comms_messages.project_id → projects  (CASCADE)
  // -------------------------------------------------------------------
  console.log("\n[2] comms_messages.project_id → projects  (CASCADE)");
  await inRollback(async (tx) => {
    const clientId = (await tx<{ id: string }[]>`SELECT id FROM clients WHERE firm_id=${FIRM_A} LIMIT 1`)[0]!.id;
    const [proj] = await tx<{ id: string }[]>`
      INSERT INTO projects (firm_id, client_id, name, current_phase, budget_total_cents)
      VALUES (${FIRM_A}, ${clientId}, 'fk-test-proj', 'briefing', 0)
      RETURNING id`;
    const [msg] = await tx<{ id: string }[]>`
      INSERT INTO comms_messages (firm_id, client_id, project_id, direction, channel, body)
      VALUES (${FIRM_A}, ${clientId}, ${proj!.id}, 'outbound', 'email', 'fk-test-msg')
      RETURNING id`;
    await tx`DELETE FROM projects WHERE id = ${proj!.id}`;
    const exists = await tx<{ id: string }[]>`SELECT id FROM comms_messages WHERE id = ${msg!.id}`;
    check(exists.length === 0, "comms_messages row CASCADE-deleted with project");
  });

  // -------------------------------------------------------------------
  // 3. documents.associated_project_id → projects (SET NULL on col only)
  // -------------------------------------------------------------------
  console.log("\n[3] documents.associated_project_id → projects  (SET NULL on column only)");
  await inRollback(async (tx) => {
    const clientId = (await tx<{ id: string }[]>`SELECT id FROM clients WHERE firm_id=${FIRM_A} LIMIT 1`)[0]!.id;
    const [proj] = await tx<{ id: string }[]>`
      INSERT INTO projects (firm_id, client_id, name, current_phase, budget_total_cents)
      VALUES (${FIRM_A}, ${clientId}, 'fk-test-proj-doc', 'briefing', 0)
      RETURNING id`;
    const [doc] = await tx<{ id: string }[]>`
      INSERT INTO documents (firm_id, source_channel, storage_path, associated_project_id)
      VALUES (${FIRM_A}, 'upload', 'fk-test/doc.pdf', ${proj!.id})
      RETURNING id`;
    await tx`DELETE FROM projects WHERE id = ${proj!.id}`;
    const [after] = await tx<{ firm_id: string; associated_project_id: string | null }[]>`
      SELECT firm_id, associated_project_id FROM documents WHERE id = ${doc!.id}`;
    check(after, "document row still exists");
    check(after?.firm_id === FIRM_A, "document.firm_id intact");
    check(after?.associated_project_id === null, "document.associated_project_id is NULL");
  });

  // -------------------------------------------------------------------
  // 4. quotes.agent_run_id → agent_runs  (SET NULL on column only)
  // -------------------------------------------------------------------
  console.log("\n[4] quotes.agent_run_id → agent_runs  (SET NULL on column only)");
  await inRollback(async (tx) => {
    const clientId = (await tx<{ id: string }[]>`SELECT id FROM clients WHERE firm_id=${FIRM_A} LIMIT 1`)[0]!.id;
    const [proj] = await tx<{ id: string }[]>`
      INSERT INTO projects (firm_id, client_id, name, current_phase, budget_total_cents)
      VALUES (${FIRM_A}, ${clientId}, 'fk-test-proj-q', 'briefing', 0)
      RETURNING id`;
    const [run] = await tx<{ id: string }[]>`
      INSERT INTO agent_runs (firm_id, agent_name, input)
      VALUES (${FIRM_A}, 'fk-test', '{}'::jsonb)
      RETURNING id`;
    const [quote] = await tx<{ id: string }[]>`
      INSERT INTO quotes (firm_id, project_id, agent_run_id, generated_by_agent)
      VALUES (${FIRM_A}, ${proj!.id}, ${run!.id}, true)
      RETURNING id`;
    await tx`DELETE FROM agent_runs WHERE id = ${run!.id}`;
    const [after] = await tx<{ firm_id: string; agent_run_id: string | null }[]>`
      SELECT firm_id, agent_run_id FROM quotes WHERE id = ${quote!.id}`;
    check(after, "quote row still exists");
    check(after?.firm_id === FIRM_A, "quote.firm_id intact");
    check(after?.agent_run_id === null, "quote.agent_run_id is NULL");
  });

  // -------------------------------------------------------------------
  // 5. tasks.assignee_user_id → users  (SET NULL on column only)
  // -------------------------------------------------------------------
  console.log("\n[5] tasks.assignee_user_id → users  (SET NULL on column only)");
  await inRollback(async (tx) => {
    // need a creator first (non-null FK to users), pick any seeded user
    const [creator] = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE firm_id = ${FIRM_A} LIMIT 1`;
    const [assignee] = await tx<{ id: string }[]>`
      INSERT INTO users (firm_id, email, name, role)
      VALUES (${FIRM_A}, ${"verifyfk+u5+" + Date.now() + "@x.sg"}, 'fk-test-u5', 'designer')
      RETURNING id`;
    const [task] = await tx<{ id: string }[]>`
      INSERT INTO tasks (firm_id, title, assignee_user_id, created_by_user_id)
      VALUES (${FIRM_A}, 'fk-test-task', ${assignee!.id}, ${creator!.id})
      RETURNING id`;
    await tx`DELETE FROM users WHERE id = ${assignee!.id}`;
    const [after] = await tx<{ firm_id: string; assignee_user_id: string | null }[]>`
      SELECT firm_id, assignee_user_id FROM tasks WHERE id = ${task!.id}`;
    check(after, "task row still exists");
    check(after?.firm_id === FIRM_A, "task.firm_id intact");
    check(after?.assignee_user_id === null, "task.assignee_user_id is NULL");
  });

  // ensure pickClientId reference is exercised so unused-var lint stays happy
  void pickClientId;

  console.log();
  if (failures.length > 0) {
    console.error(`${failures.length} FAILURE(S):`);
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
  console.log(`All composite-FK assertions passed.`);
}

main()
  .then(() => sql.end().then(() => process.exit(0)))
  .catch((e) => { console.error(e); sql.end().finally(() => process.exit(2)); });
