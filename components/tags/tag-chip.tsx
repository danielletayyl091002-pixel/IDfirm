import { cn } from "@/lib/utils";
import type { TagColor } from "@/lib/db/schema";

const COLOR_CLASSES: Record<TagColor, string> = {
  emerald: "bg-primary/15 text-primary",
  gold:    "bg-accent/25 text-accent-foreground",
  red:     "bg-destructive/15 text-destructive",
  amber:   "bg-warning/20 text-warning-foreground",
  blue:    "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  purple:  "bg-purple-500/15 text-purple-700 dark:text-purple-300",
  gray:    "bg-muted text-muted-foreground",
  pink:    "bg-pink-500/15 text-pink-700 dark:text-pink-300",
};

export function TagChip({
  name,
  color,
  size = "sm",
  className,
  onClick,
  onRemove,
}: {
  name: string;
  color: TagColor;
  size?: "xs" | "sm";
  className?: string;
  onClick?: () => void;
  onRemove?: () => void;
}) {
  const base = "inline-flex items-center gap-1 rounded-full font-medium transition-colors";
  const sizeCls = size === "xs" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs";
  return (
    <span
      onClick={onClick}
      className={cn(base, sizeCls, COLOR_CLASSES[color], onClick && "cursor-pointer hover:brightness-110", className)}
    >
      {name}
      {onRemove && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          className="ml-0.5 rounded-full hover:bg-black/10"
          aria-label={`Remove tag ${name}`}
        >
          ×
        </button>
      )}
    </span>
  );
}
