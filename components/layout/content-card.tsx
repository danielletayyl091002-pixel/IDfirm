import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Rounded, shadowed content surface. Replaces the old "rounded-md border"
 * pattern across list pages. Use for any block of content that should
 * feel like its own canvas — tables, forms, empty states.
 *
 * Composition:
 *   <ContentCard>
 *     <ContentCardHeader title="Recent runs" action={<Button>New</Button>} />
 *     <ContentCardBody>{...}</ContentCardBody>
 *   </ContentCard>
 *
 * Omit the header for bare surfaces (e.g., tables whose header is already
 * above the card).
 */
export function ContentCard({
  children,
  className,
  padded = false,
}: {
  children: React.ReactNode;
  className?: string;
  /** Add default p-6. Default false so tables can render flush to edges. */
  padded?: boolean;
}) {
  return (
    <section
      className={cn(
        "rounded-2xl border bg-card shadow-sm transition-shadow hover:shadow-md",
        padded && "p-6",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function ContentCardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4 border-b px-6 py-4", className)}>
      <div className="space-y-0.5">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
}

export function ContentCardBody({
  children,
  className,
  padded = true,
}: {
  children: React.ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return <div className={cn(padded && "p-6", className)}>{children}</div>;
}
