"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { createVariationAction } from "./actions";

export function CreateVariationButton({ parentQuoteId }: { parentQuoteId: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  function go(seed: boolean) {
    start(async () => {
      try {
        const res = await createVariationAction(parentQuoteId, seed);
        toast.success("Variation created");
        router.push(`/dashboard/quotes/${res.id}`);
      } catch (e) { toast.error("Failed", { description: e instanceof Error ? e.message : "" }); }
    });
  }
  return (
    <div className="flex gap-2">
      <Button onClick={() => go(false)} disabled={pending}>New (blank)</Button>
      <Button variant="outline" onClick={() => go(true)} disabled={pending}>New (copy parent lines)</Button>
    </div>
  );
}
