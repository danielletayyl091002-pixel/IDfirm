/**
 * Meta-verifier: runs every Phase 2 verify script in sequence.
 * Fails fast on first script error.
 */

import "dotenv/config";
import { spawnSync } from "node:child_process";

const SCRIPTS = [
  "scripts/verify-procurement.ts",
  "scripts/verify-documents.ts",
  "scripts/verify-reporting.ts",
  "scripts/verify-variations-comms.ts",
];

let firstFail: string | null = null;
for (const s of SCRIPTS) {
  console.log(`\n==============================================`);
  console.log(`Running ${s}`);
  console.log(`==============================================`);
  const r = spawnSync("pnpm", ["-s", "tsx", s], {
    cwd: process.cwd(), stdio: "inherit",
    shell: process.platform === "win32",
    env: process.env,
  });
  if (r.status !== 0) { firstFail = s; break; }
}

console.log(`\n==============================================`);
if (firstFail) { console.error(`FAIL: ${firstFail}`); process.exit(1); }
console.log("All Phase 2 verify scripts passed.");
process.exit(0);
