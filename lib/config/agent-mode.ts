/**
 * SERVER-ONLY agent-mode helpers. Reads/writes firms.agent_modes through
 * withFirm + the shared postgres client. Do NOT import from a "use client"
 * component — that pulls postgres into the browser bundle and breaks the
 * build. Client components should import from ./workflow-keys instead.
 */

// Server-only marker: a Next.js client bundle does NOT define `process`,
// while Node (including tsx runners) does. This guard replaces the
// `import "server-only"` marker: it throws if the module is ever evaluated
// in a non-Node (i.e. browser / webpack client) context, but allows
// verification scripts (and the real server runtime) to load it normally.
if (typeof window !== "undefined") {
  throw new Error(
    "lib/config/agent-mode: server-only module imported from client context",
  );
}
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { firms } from "@/lib/db/schema";
import { WORKFLOW_KEYS, type WorkflowKey } from "./workflow-keys";

export { WORKFLOW_KEYS, WORKFLOW_INFO, type WorkflowKey } from "./workflow-keys";

type ModeMap = Partial<Record<WorkflowKey, "manual" | "agent">>;

export function apiKeysPresent(): { anthropic: boolean; openai: boolean } {
  return { anthropic: !!process.env.ANTHROPIC_API_KEY, openai: !!process.env.OPENAI_API_KEY };
}
function hasAnyKey() { const k = apiKeysPresent(); return k.anthropic || k.openai; }

export async function isAgentEnabled(firmId: string, workflow: WorkflowKey): Promise<boolean> {
  const [firm] = await db.select({ modes: firms.agentModes }).from(firms).where(eq(firms.id, firmId));
  if (!firm) return false;
  const modes = (firm.modes as ModeMap) ?? {};
  return modes[workflow] === "agent" && hasAnyKey();
}

export async function getAgentModes(firmId: string): Promise<Record<WorkflowKey, "manual" | "agent">> {
  const [firm] = await db.select({ modes: firms.agentModes }).from(firms).where(eq(firms.id, firmId));
  const stored = ((firm?.modes as ModeMap) ?? {});
  const out = {} as Record<WorkflowKey, "manual" | "agent">;
  for (const k of WORKFLOW_KEYS) out[k] = stored[k] === "agent" ? "agent" : "manual";
  return out;
}

export async function setAgentMode(firmId: string, workflow: WorkflowKey, mode: "manual" | "agent"): Promise<void> {
  const current = await getAgentModes(firmId);
  current[workflow] = mode;
  await db.update(firms).set({ agentModes: current }).where(eq(firms.id, firmId));
}
