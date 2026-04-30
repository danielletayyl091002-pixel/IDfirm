"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * URL-driven tab bar for the client detail page. Mirrors the project detail
 * pattern in /dashboard/projects/[id]/_shared.tsx.
 */
export type ClientTabKey =
  | "overview"
  | "projects"
  | "comms"
  | "touchpoints"
  | "dlp-defects"
  | "maintenance"
  | "upsell"
  | "referrals"
  | "notes"
  | "tasks"
  | "activity";

export function ClientTabBar({
  activeTab,
  visibleTabs,
}: {
  activeTab: ClientTabKey;
  visibleTabs: { key: ClientTabKey; label: string; count?: number }[];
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
