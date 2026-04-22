"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/sonner";
import { TagChip } from "./tag-chip";
import type { TagRow } from "@/lib/db/queries/tags";
import { tagEntityAction, untagEntityAction } from "@/app/dashboard/_polymorphic/tags-actions";

export function EntityTagsDisplay({
  entityType,
  entityId,
  currentTags,
  availableTags,
  editable = true,
  className,
}: {
  entityType: string;
  entityId: string;
  currentTags: TagRow[];
  availableTags: TagRow[];
  editable?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const currentSet = new Set(currentTags.map((t) => t.id));
  const unapplied = availableTags.filter((t) => !currentSet.has(t.id));

  async function apply(tagId: string) {
    setPending(true);
    try {
      const res = await tagEntityAction(tagId, entityType, entityId);
      if (res.ok) router.refresh();
      else toast.error("Couldn't tag", { description: (res as { error: string }).error });
    } finally { setPending(false); }
  }
  async function remove(tagId: string) {
    setPending(true);
    try {
      const res = await untagEntityAction(tagId, entityType, entityId);
      if (res.ok) router.refresh();
      else toast.error("Couldn't untag");
    } finally { setPending(false); }
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-1.5">
        {currentTags.map((t) => (
          <TagChip
            key={t.id}
            name={t.name}
            color={t.color}
            onRemove={editable ? () => remove(t.id) : undefined}
          />
        ))}
        {editable && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" disabled={pending}>
                {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                Tag
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel>Apply tag</DropdownMenuLabel>
              {unapplied.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">All tags applied</div>
              ) : unapplied.map((t) => (
                <DropdownMenuItem key={t.id} onSelect={() => apply(t.id)}>
                  <TagChip name={t.name} color={t.color} size="xs" />
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <a href="/dashboard/settings/tags">Manage tags →</a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
