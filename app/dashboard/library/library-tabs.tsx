"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MaterialsTab } from "./materials-tab";
import { LaborTab } from "./labor-tab";
import type { MaterialRow } from "@/lib/validation/material";
import type { LaborRow } from "@/lib/validation/labor";

export function LibraryTabs(props: {
  initialTab: "materials" | "labor";
  searchQuery: string;
  category: string;
  materials: { rows: MaterialRow[]; nextCursor: string | null; total: number };
  labor: { rows: LaborRow[]; nextCursor: string | null; total: number };
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function setTab(next: string) {
    const params = new URLSearchParams(searchParams);
    params.set("tab", next);
    params.delete("cursor");
    router.push(`/dashboard/library?${params.toString()}`);
  }

  return (
    <Tabs value={props.initialTab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="materials">Materials ({props.materials.total})</TabsTrigger>
        <TabsTrigger value="labor">Labor rates ({props.labor.total})</TabsTrigger>
      </TabsList>
      <TabsContent value="materials">
        <MaterialsTab
          initialRows={props.materials.rows}
          nextCursor={props.materials.nextCursor}
          initialSearch={props.searchQuery}
          initialCategory={props.category}
        />
      </TabsContent>
      <TabsContent value="labor">
        <LaborTab initialRows={props.labor.rows} nextCursor={props.labor.nextCursor} />
      </TabsContent>
    </Tabs>
  );
}
