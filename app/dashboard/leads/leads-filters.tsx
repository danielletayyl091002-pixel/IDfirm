"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LEAD_STATUSES, PROPERTY_TYPES } from "@/lib/validation/lead";

export function LeadsFilters({
  currentQ,
  currentStatus,
  currentPropertyType,
}: { currentQ: string; currentStatus: string; currentPropertyType: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = React.useState(currentQ);

  function apply(patch: Record<string, string>) {
    const params = new URLSearchParams(sp);
    params.delete("cursor");
    for (const [k, v] of Object.entries(patch)) {
      if (v && v !== "all") params.set(k, v);
      else params.delete(k);
    }
    router.push(`/dashboard/leads?${params.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form onSubmit={(e) => { e.preventDefault(); apply({ q }); }} className="flex items-center gap-2">
        <Input placeholder="Search name or email…" value={q} onChange={(e) => setQ(e.target.value)} className="w-72" />
        <Button type="submit" variant="secondary" size="sm">Search</Button>
      </form>
      <Select value={currentStatus} onValueChange={(v) => apply({ status: v })}>
        <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          {LEAD_STATUSES.map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={currentPropertyType} onValueChange={(v) => apply({ propertyType: v })}>
        <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All property types</SelectItem>
          {PROPERTY_TYPES.map((t) => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
