"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDevSession } from "@/lib/auth/dev-login";
import { db, withFirm } from "@/lib/db/client";
import { firms, events } from "@/lib/db/schema";
import { getAgentModes, setAgentMode, apiKeysPresent, type WorkflowKey, WORKFLOW_KEYS } from "@/lib/config/agent-mode";

async function session() {
  const s = await getDevSession();
  if (!s) throw new Error("Not authenticated");
  return s;
}

export async function updateFirmProfileAction(input: unknown) {
  const s = await session();
  const data = z.object({
    name: z.string().min(1).max(200),
    uen: z.string().max(30).nullable(),
    gstRegistered: z.boolean(),
    casetrustRegistered: z.boolean(),
    casetrustNumber: z.string().max(50).nullable(),
    invoiceNumberPrefix: z.string().min(1).max(20),
    defaultDepositPctBps: z.number().int().min(0).max(10_000),
  }).parse(input);
  await db.update(firms).set(data).where(eq(firms.id, s.firmId));
  revalidatePath("/dashboard/settings/firm");
  return { ok: true as const };
}

export async function toggleAgentModeAction(workflow: string, mode: "manual" | "agent") {
  const s = await session();
  const key = z.enum(WORKFLOW_KEYS).parse(workflow) as WorkflowKey;
  if (mode === "agent" && !apiKeysPresent().anthropic && !apiKeysPresent().openai) {
    return { ok: false as const, error: "api_key_missing" };
  }
  const before = (await getAgentModes(s.firmId))[key];
  await setAgentMode(s.firmId, key, mode);
  await withFirm(s.firmId, (tx) => tx.insert(events).values({
    firmId: s.firmId, name: "firm.agent_mode_changed", actorUserId: s.userId,
    subjectType: "firm", subjectId: s.firmId,
    payload: { workflowKey: key, from: before, to: mode },
  }));
  revalidatePath("/dashboard/settings/agents");
  return { ok: true as const };
}
