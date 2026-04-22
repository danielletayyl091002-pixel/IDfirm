import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { getAgentModes, apiKeysPresent } from "@/lib/config/agent-mode";
import { PageHeader } from "@/components/layout/page-header";
import { AgentsForm } from "./form";

export default async function AgentsSettingsPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const modes = await getAgentModes(s.firmId);
  const keys = apiKeysPresent();
  return (
    <div>
      <PageHeader
        title="Agent mode"
        subtitle="Toggle deterministic (manual) vs. AI-assisted (agent) flows per workflow."
      />
      <AgentsForm modes={modes} keysPresent={keys.anthropic || keys.openai} />
    </div>
  );
}
