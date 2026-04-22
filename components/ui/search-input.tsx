"use client";

import * as React from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * URL-synced search input. Submits to ?q=<term> on Enter; Clear resets.
 * Preserves other query params. Esc also clears (stretch).
 */
export function SearchInput({
  placeholder = "Search…",
  paramName = "q",
  className,
}: {
  placeholder?: string;
  paramName?: string;
  className?: string;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const pathname = usePathname();
  const initial = sp.get(paramName) ?? "";
  const [value, setValue] = React.useState(initial);

  // Keep input in sync if the URL param changes externally.
  React.useEffect(() => { setValue(initial); }, [initial]);

  function commit(next: string) {
    const params = new URLSearchParams(sp);
    params.delete("cursor");
    if (next) params.set(paramName, next);
    else params.delete(paramName);
    router.push(`${pathname}?${params.toString()}` as never);
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); commit(value.trim()); }}
      className={cn("relative flex items-center gap-1", className)}
    >
      <Search className="pointer-events-none absolute left-2 h-4 w-4 text-muted-foreground" />
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") { setValue(""); commit(""); } }}
        placeholder={placeholder}
        className="h-9 w-full pl-8 pr-8"
        aria-label={placeholder}
      />
      {value && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Clear search"
          className="absolute right-0 h-9 w-9"
          onClick={() => { setValue(""); commit(""); }}
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </form>
  );
}
