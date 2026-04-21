import { getAgentModes, apiKeysPresent } from "@/lib/config/agent-mode";

export async function ReportAgentBanner({ firmId, workflowKey }: { firmId: string; workflowKey: "reporting" }) {
  const modes = await getAgentModes(firmId);
  if (modes[workflowKey] !== "agent") return null;
  const { anthropic } = apiKeysPresent();
  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      Agent mode on — executive narrative will appear here in Phase 3. {anthropic ? "" : "(Set ANTHROPIC_API_KEY first.)"}
    </div>
  );
}
