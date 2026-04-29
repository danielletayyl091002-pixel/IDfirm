"use client";

import { DocumentCard } from "./document-card";
import type { DocCardRow } from "../_shared/types";

export function Grid({
  rows, selected, onToggle,
}: {
  rows: DocCardRow[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {rows.map((r) => (
        <DocumentCard
          key={r.id}
          row={r}
          selected={selected.has(r.id)}
          onToggle={onToggle}
        />
      ))}
    </div>
  );
}
