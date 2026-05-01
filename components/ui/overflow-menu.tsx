"use client";

import * as React from "react";
import { MoreHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

/**
 * Overflow menu — UI polish-1.
 *
 * Used in page headers to collapse secondary actions (Import / Export / etc.)
 * behind a single "..." button so primary CTAs (e.g. "+ Add material") stay
 * visually dominant.
 *
 * Items are rendered as `<DropdownMenuItem>` with a click handler. Use the
 * `href` form for navigations (an anchor is rendered) or `onSelect` for
 * actions that open a dialog or call a server action.
 */
export type OverflowMenuItem = {
  label: React.ReactNode;
  onSelect?: () => void;
  href?: string;
  /** Show as muted destructive (red) text — e.g. for irreversible actions. */
  destructive?: boolean;
  /** Optional leading icon. */
  icon?: React.ComponentType<{ className?: string }>;
};

export function OverflowMenu({
  items,
  ariaLabel = "More actions",
  align = "end",
}: {
  items: OverflowMenuItem[];
  ariaLabel?: string;
  align?: "start" | "center" | "end";
}) {
  if (items.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" aria-label={ariaLabel} className="h-9 w-9">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align}>
        {items.map((it, i) => {
          const Icon = it.icon;
          const content = (
            <>
              {Icon && <Icon className="mr-2 h-4 w-4 opacity-70" />}
              {it.label}
            </>
          );
          if (it.href) {
            return (
              <DropdownMenuItem key={i} asChild>
                <a href={it.href} className={it.destructive ? "text-destructive" : undefined}>
                  {content}
                </a>
              </DropdownMenuItem>
            );
          }
          return (
            <DropdownMenuItem
              key={i}
              onSelect={(e) => {
                e.preventDefault();
                it.onSelect?.();
              }}
              className={it.destructive ? "text-destructive focus:text-destructive" : undefined}
            >
              {content}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
