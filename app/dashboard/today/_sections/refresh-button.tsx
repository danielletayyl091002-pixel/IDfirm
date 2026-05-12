"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

/**
 * Slice multi-role-audit (O-M1): incremental refresh via
 * router.refresh() instead of full-page navigation. The Today page is
 * `force-dynamic`, so router.refresh() refetches every section in place
 * without losing scroll/state.
 */
export function RefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
      className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted disabled:opacity-60"
    >
      <RefreshCw className={`h-3 w-3 ${pending ? "animate-spin" : ""}`} /> Refresh
    </button>
  );
}
