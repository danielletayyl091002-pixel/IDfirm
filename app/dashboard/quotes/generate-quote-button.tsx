"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { generateQuoteFromLeadAction } from "./actions";

/**
 * Small button for now — later this becomes a dialog picking a lead.
 * Prompts for a lead UUID (dev-grade UX); once agent runs, redirects to
 * the editor. When ANTHROPIC_API_KEY is missing, surfaces the typed
 * error from the agent as a toast.
 */
export function GenerateQuoteButton() {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  function run() {
    const leadId = window.prompt("Paste the lead UUID to generate a quote from:");
    if (!leadId) return;
    startTransition(async () => {
      const res = await generateQuoteFromLeadAction(leadId.trim());
      if (res.ok) {
        toast.success("Quote drafted");
        router.push(`/dashboard/quotes/${res.quoteId}`);
      } else if (res.code === "missing_api_key") {
        toast.error("Agent key missing", { description: "Set ANTHROPIC_API_KEY in .env to enable." });
      } else if (res.code === "duplicate_draft") {
        toast.error("Duplicate draft exists", { description: "An agent-generated draft is already open for this project." });
      } else if (res.code === "lead_not_found") {
        toast.error("Lead not found");
      } else {
        toast.error("Agent failed", { description: (res as { message?: string }).message ?? res.code });
      }
    });
  }

  return (
    <Button disabled={pending} onClick={run}>
      {pending ? "Running agent…" : "Generate quote"}
    </Button>
  );
}
