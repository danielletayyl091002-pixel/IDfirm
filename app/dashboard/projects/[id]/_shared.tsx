"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * URL-driven tab bar for the project detail page. The active tab is read
 * from the `?tab=` search param; clicking a trigger calls
 * `router.replace(?tab=<value>)` so tabs are deep-linkable. The actual tab
 * body is rendered by the server `page.tsx` based on the same search param,
 * so each tab is a normal RSC and can fetch its own data.
 *
 * Mobile: the TabsList is horizontally scrollable (overflow-x-auto).
 */
export type ProjectTabKey =
  | "overview"
  | "milestones"
  | "permits"
  | "subcontractors"
  | "disputes"
  | "linked"
  | "documents"
  | "job-costing"
  | "daily-logs"
  | "dlp-defects"
  | "touchpoints"
  | "maintenance"
  | "notes"
  | "tasks"
  | "activity";

export function ProjectTabBar({
  activeTab,
  visibleTabs,
}: {
  activeTab: ProjectTabKey;
  visibleTabs: { key: ProjectTabKey; label: string; count?: number }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  function setTab(next: string) {
    const params = new URLSearchParams(sp);
    params.set("tab", next);
    router.replace(`${pathname}?${params.toString()}` as never, { scroll: false });
  }

  return (
    <Tabs value={activeTab} onValueChange={setTab} className="w-full">
      <TabsList className="flex h-auto w-full flex-nowrap justify-start gap-1 overflow-x-auto p-1">
        {visibleTabs.map((t) => (
          <TabsTrigger key={t.key} value={t.key} className="flex-shrink-0 whitespace-nowrap">
            {t.label}
            {typeof t.count === "number" ? ` (${t.count})` : ""}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
