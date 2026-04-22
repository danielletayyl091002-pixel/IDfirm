"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/sonner";
import { WORKFLOW_INFO, type WorkflowKey, WORKFLOW_KEYS } from "@/lib/config/workflow-keys";
import { toggleAgentModeAction } from "../actions";

export function AgentsForm({
  modes,
  keysPresent,
}: {
  modes: Record<WorkflowKey, "manual" | "agent">;
  keysPresent: boolean;
}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();

  function toggle(k: WorkflowKey, next: boolean) {
    start(async () => {
      const res = await toggleAgentModeAction(k, next ? "agent" : "manual");
      if (res.ok) { toast.success(`${WORKFLOW_INFO[k].name}: ${next ? "agent" : "manual"}`); router.refresh(); }
      else if (res.error === "api_key_missing") toast.error("Agent mode requires ANTHROPIC_API_KEY in .env");
    });
  }

  return (
    <div className="space-y-3">
      {!keysPresent && (
        <div className="rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          No API key detected. Agent toggles are disabled — flipping to agent requires <code>ANTHROPIC_API_KEY</code> in <code>.env</code>.
        </div>
      )}
      {WORKFLOW_KEYS.map((k) => {
        const info = WORKFLOW_INFO[k];
        const mode = modes[k];
        const disabled = !keysPresent || pending;
        return (
          <div key={k} className="flex items-start justify-between gap-4 rounded-lg border bg-card p-4">
            <div>
              <div className="font-medium">{info.name}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                <div><b>Manual:</b> {info.manual}</div>
                <div><b>Agent:</b> {info.agent}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">{mode}</span>
              <Switch
                checked={mode === "agent"}
                disabled={disabled}
                onCheckedChange={(b) => toggle(k, b)}
                title={!keysPresent ? "Agent mode requires ANTHROPIC_API_KEY in .env" : undefined}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
