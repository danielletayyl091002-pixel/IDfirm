import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { getAgentModes, apiKeysPresent } from "@/lib/config/agent-mode";
import { AgentsForm } from "./form";

export default async function AgentsSettingsPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const modes = await getAgentModes(s.firmId);
  const keys = apiKeysPresent();
  return <AgentsForm modes={modes} keysPresent={keys.anthropic || keys.openai} />;
}
