"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Boxes, Users, FileSignature, Store, FileText, ShoppingCart,
  PackageCheck, ReceiptText, CalendarClock, BarChart3, MessageSquare, Settings,
  ChevronDown, ChevronRight, Info, FolderKanban,
} from "lucide-react";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: NavItem[];
};

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "Workspace",
    items: [
      { href: "/dashboard", name: "Dashboard", icon: LayoutDashboard },
      { href: "/dashboard/library", name: "Library", icon: Boxes },
      { href: "/dashboard/leads", name: "Leads", icon: Users },
      { href: "/dashboard/projects", name: "Projects", icon: FolderKanban },
      { href: "/dashboard/quotes", name: "Quotes", icon: FileSignature },
      {
        href: "/dashboard/procurement", name: "Procurement", icon: ShoppingCart,
        children: [
          { href: "/dashboard/procurement/vendors", name: "Vendors", icon: Store },
          { href: "/dashboard/procurement/purchase-orders", name: "Purchase orders", icon: FileText },
          { href: "/dashboard/procurement/goods-received", name: "Goods received", icon: PackageCheck },
          { href: "/dashboard/procurement/supplier-invoices", name: "Supplier invoices", icon: ReceiptText },
          { href: "/dashboard/procurement/payment-runs", name: "Payment runs", icon: CalendarClock },
        ],
      },
      { href: "/dashboard/documents", name: "Documents", icon: FileText },
    ],
  },
  {
    section: "Insights",
    items: [
      { href: "/dashboard/reports", name: "Reports", icon: BarChart3 },
      { href: "/dashboard/comms", name: "Comms", icon: MessageSquare },
    ],
  },
  {
    section: "Settings",
    items: [
      {
        href: "/dashboard/settings", name: "Settings", icon: Settings,
        children: [
          { href: "/dashboard/settings/firm", name: "Firm", icon: Store },
          { href: "/dashboard/settings/agents", name: "Agents", icon: LayoutDashboard },
          { href: "/dashboard/settings/integrations", name: "Integrations", icon: Boxes },
        ],
      },
    ],
  },
];

export function Sidebar({ footer }: { footer?: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <aside className="flex h-full w-full flex-col gap-1 border-r bg-card/40 px-3 py-4">
      <BrandMark />
      <nav className="mt-4 flex-1 space-y-6 overflow-y-auto pr-1">
        {NAV.map((group) => (
          <div key={group.section}>
            <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.section}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavNode key={item.href} item={item} pathname={pathname} depth={0} />
              ))}
            </div>
          </div>
        ))}
      </nav>
      {footer && (
        <div className="mt-2 border-t pt-3">{footer}</div>
      )}
    </aside>
  );
}

function BrandMark() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2 px-3 py-1">
      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
        <span className="font-serif text-sm font-bold leading-none">ID</span>
      </div>
      <span className="text-sm font-semibold tracking-tight">ID-Ops</span>
    </Link>
  );
}

function NavNode({ item, pathname, depth }: { item: NavItem; pathname: string; depth: number }) {
  const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"));
  const hasChildren = Boolean(item.children?.length);
  const childActive = hasChildren && item.children!.some((c) => pathname === c.href || pathname.startsWith(c.href + "/"));
  const [open, setOpen] = React.useState(childActive || isActive);
  React.useEffect(() => { if (childActive) setOpen(true); }, [childActive]);

  const Icon = item.icon;

  return (
    <div>
      <div className="flex items-center">
        <Link
          href={item.href as never}
          className={cn(
            "group flex flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
            isActive
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-foreground/80 hover:bg-muted hover:text-foreground",
            depth > 0 && "pl-9",
          )}
        >
          <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-primary-foreground" : "text-muted-foreground group-hover:text-foreground")} />
          <span className="truncate">{item.name}</span>
        </Link>
        {hasChildren && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={open ? "Collapse section" : "Expand section"}
          >
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
      {hasChildren && open && (
        <div className="mt-0.5 space-y-0.5">
          {item.children!.map((c) => (
            <NavNode key={c.href} item={c} pathname={pathname} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export function DevOnlyChip() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-muted-foreground"
      title="This user-switcher and the dev login bypass are disabled in production builds."
    >
      <Info className="h-2.5 w-2.5" />
      Dev mode
    </span>
  );
}
