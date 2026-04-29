"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type DocTabKey = "preview" | "metadata" | "versions" | "replace" | "linked";

export function DocTabBar({
  activeTab, visibleTabs,
}: {
  activeTab: DocTabKey;
  visibleTabs: { key: DocTabKey; label: string }[];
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
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
