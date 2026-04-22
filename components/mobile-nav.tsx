"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet, SheetContent, SheetTrigger, SheetTitle, SheetDescription, SheetClose,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/**
 * Links here mirror the desktop top-nav. Kept in this file so the desktop
 * <nav> and the mobile Sheet don't drift.
 */
export const DASHBOARD_NAV_LINKS = [
  { href: "/dashboard",                name: "Home" },
  { href: "/dashboard/library",        name: "Library" },
  { href: "/dashboard/leads",          name: "Leads" },
  { href: "/dashboard/projects",       name: "Projects" },
  { href: "/dashboard/quotes",         name: "Quotes" },
  { href: "/dashboard/procurement/vendors", name: "Vendors" },
  { href: "/dashboard/procurement/purchase-orders", name: "POs" },
  { href: "/dashboard/procurement/goods-received", name: "GRNs" },
  { href: "/dashboard/procurement/supplier-invoices", name: "Invoices" },
  { href: "/dashboard/procurement/payment-runs", name: "Payment runs" },
  { href: "/dashboard/documents",      name: "Documents" },
  { href: "/dashboard/comms",          name: "Comms" },
  { href: "/dashboard/reports",        name: "Reports" },
  { href: "/dashboard/settings",       name: "Settings" },
] as const;

export function MobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button size="icon" variant="ghost" aria-label="Open navigation" className="md:hidden">
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72">
        <SheetTitle>ID-Ops</SheetTitle>
        <SheetDescription className="sr-only">Dashboard navigation</SheetDescription>
        <nav className="mt-6 flex flex-col gap-1">
          {DASHBOARD_NAV_LINKS.map((l) => {
            const active = pathname === l.href || (l.href !== "/dashboard" && pathname.startsWith(l.href));
            return (
              <SheetClose asChild key={l.href}>
                <Link
                  href={l.href as never}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm transition-colors",
                    active
                      ? "bg-accent text-accent-foreground font-medium"
                      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  {l.name}
                </Link>
              </SheetClose>
            );
          })}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
