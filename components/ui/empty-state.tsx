import * as React from "react";
import { type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Centered empty-state block for list pages.
 *
 * Usage:
 *   <EmptyState
 *     icon={FileText}
 *     title="No documents yet"
 *     description="Upload a contract, invoice, or floorplan to start routing."
 *     cta={<Link href="/dashboard/documents/upload"><Button>Upload document</Button></Link>}
 *   />
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  cta,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: React.ReactNode;
  cta?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 py-16 text-center", className)}>
      {Icon && (
        <div className="rounded-full bg-muted p-3 text-muted-foreground">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <div className="space-y-1">
        <h3 className="text-base font-medium">{title}</h3>
        {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      </div>
      {cta && <div className="mt-2">{cta}</div>}
    </div>
  );
}
