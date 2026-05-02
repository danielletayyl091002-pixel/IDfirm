"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Boxes, Users, Users2, FileSignature, FileCheck, Receipt, Store, FileText, ShoppingCart,
  PackageCheck, ReceiptText, CalendarClock, BarChart3, MessageSquare, Settings,
  ChevronDown, ChevronRight, Info, FolderKanban, CheckSquare, Tags, ShieldCheck, Inbox, UserCog,
  Sunrise, Hammer, Scale, Siren, Crown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { hasPermission, type Permission } from "@/lib/auth/permissions";
import type { UserRole } from "@/lib/db/schema";

type NavItem = {
  href: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: NavItem[];
  /** Key into the Sidebar `badges` prop — if present, renders the badge count next to the item. */
  badgeKey?: string;
  /** If present, item is only shown when hasPermission(role, permission) is true. */
  requiresPermission?: Permission;
};

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "Workspace",
    items: [
      { href: "/dashboard/today", name: "Today", icon: Sunrise, badgeKey: "today" },
      { href: "/dashboard/overview", name: "Overview", icon: LayoutDashboard },
      { href: "/dashboard/my-tasks", name: "My tasks", icon: CheckSquare, badgeKey: "myTasks" },
      { href: "/dashboard/approvals", name: "Approvals", icon: ShieldCheck, badgeKey: "approvals", requiresPermission: "APPROVAL_VIEW_QUEUE" },
      { href: "/dashboard/my-requests", name: "My requests", icon: Inbox },
      { href: "/dashboard/library", name: "Library", icon: Boxes },
      { href: "/dashboard/leads", name: "Leads", icon: Users },
      { href: "/dashboard/clients", name: "Clients", icon: Users2 },
      { href: "/dashboard/projects", name: "Projects", icon: FolderKanban },
      { href: "/dashboard/permits", name: "Permits", icon: ShieldCheck, badgeKey: "permits", requiresPermission: "PERMIT_VIEW" },
      { href: "/dashboard/quotes", name: "Quotes", icon: FileSignature },
      { href: "/dashboard/contracts", name: "Contracts", icon: FileCheck },
      { href: "/dashboard/invoices", name: "Invoices", icon: Receipt },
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
      { href: "/dashboard/subcontractors", name: "Subcontractors", icon: Hammer, badgeKey: "subcontractors", requiresPermission: "SUBCONTRACTOR_VIEW" },
      { href: "/dashboard/disputes", name: "Disputes", icon: Scale, badgeKey: "disputes", requiresPermission: "DISPUTE_VIEW" },
      { href: "/dashboard/documents", name: "Documents", icon: FileText },
    ],
  },
  {
    section: "Insights",
    items: [
      { href: "/dashboard/reports", name: "Reports", icon: BarChart3 },
      { href: "/dashboard/financials", name: "Financials", icon: BarChart3, badgeKey: "financials", requiresPermission: "FINANCIALS_OWN_PROJECTS" },
      { href: "/dashboard/clients-pipeline", name: "Client pipeline", icon: Crown, badgeKey: "clientPipeline", requiresPermission: "CLIENT_VIEW_ALL" },
      { href: "/dashboard/comms", name: "Comms", icon: MessageSquare },
      { href: "/dashboard/safety/incidents", name: "Safety", icon: Siren, badgeKey: "safety", requiresPermission: "INCIDENT_REPORT" },
    ],
  },
  {
    section: "Settings",
    items: [
      {
        href: "/dashboard/settings", name: "Settings", icon: Settings,
        children: [
          { href: "/dashboard/settings/firm", name: "Firm", icon: Store },
          { href: "/dashboard/settings/users", name: "Users", icon: UserCog, requiresPermission: "USER_MANAGE" },
          { href: "/dashboard/settings/agents", name: "Agents", icon: LayoutDashboard },
          { href: "/dashboard/settings/tags", name: "Tags", icon: Tags },
          { href: "/dashboard/settings/integrations", name: "Integrations", icon: Boxes },
        ],
      },
    ],
  },
];

/**
 * Badge shape. Each key corresponds to a NavItem.badgeKey. Renders as a
 * small pill next to the item. `tone` controls the pill color — red for
 * overdue / destructive, emerald for neutral counts.
 */
export type SidebarBadges = Record<string, { count: number; tone: "red" | "emerald" | "muted" } | undefined>;

export function Sidebar({
  footer, badges, role,
}: {
  footer?: React.ReactNode;
  badges?: SidebarBadges;
  /** Current user's role — used to hide items whose `requiresPermission` is not granted. */
  role?: UserRole;
}) {
  const pathname = usePathname();

  function visible(item: NavItem): boolean {
    if (!item.requiresPermission) return true;
    if (!role) return true; // unknown role → show (fail-open in dev)
    return hasPermission({ id: "", role }, item.requiresPermission);
  }

  return (
    <aside className="flex h-full w-full flex-col gap-1 border-r bg-card/40 px-3 py-4">
      <BrandMark />
      <nav className="mt-3 flex-1 space-y-5 overflow-y-auto pr-1">
        {NAV.map((group) => {
          const items = group.items.filter(visible).map((item) => ({
            ...item,
            children: item.children?.filter(visible),
          }));
          if (items.length === 0) return null;
          return (
            <div key={group.section}>
              <div className="px-3 py-2 text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground/70">
                {group.section}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => (
                  <NavNode key={item.href} item={item} pathname={pathname} depth={0} badges={badges} />
                ))}
              </div>
            </div>
          );
        })}
      </nav>
      {footer && (
        <div className="mt-2 border-t pt-3">{footer}</div>
      )}
    </aside>
  );
}

function BrandMark() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2 px-3 py-1 transition-colors duration-150">
      <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-sm">
        <span className="font-serif text-[11px] font-bold leading-none">ID</span>
      </div>
      <span className="text-sm font-semibold tracking-tight">
        ID-<span className="text-emerald-600 dark:text-emerald-500">Ops</span>
      </span>
    </Link>
  );
}

function NavNode({ item, pathname, depth, badges }: { item: NavItem; pathname: string; depth: number; badges?: SidebarBadges }) {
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
            "group flex flex-1 items-center gap-2.5 rounded-md px-3 py-1.5 text-sm transition-colors duration-150 ease-out",
            isActive
              ? "border-l-2 border-emerald-600 bg-emerald-600/15 text-emerald-700 dark:text-emerald-400"
              : "text-foreground/80 hover:bg-muted/60 hover:text-foreground",
            depth > 0 && "pl-9",
          )}
        >
          <Icon className={cn("h-[18px] w-[18px] shrink-0 transition-opacity", isActive ? "opacity-100 text-emerald-700 dark:text-emerald-400" : "opacity-80 text-muted-foreground group-hover:opacity-100 group-hover:text-foreground")} />
          <span className="truncate">{item.name}</span>
          {item.badgeKey && badges?.[item.badgeKey] && badges[item.badgeKey]!.count > 0 && (
            <span className={cn(
              "ml-auto inline-flex h-4 shrink-0 items-center rounded-full px-1.5 text-[10px] font-medium font-mono tabular-nums",
              isActive ? "bg-emerald-600/20 text-emerald-700 dark:text-emerald-400" :
              badges[item.badgeKey]!.tone === "red" ? "bg-amber-500/20 text-amber-700 dark:text-amber-400" :
              badges[item.badgeKey]!.tone === "emerald" ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400" :
              "bg-muted-foreground/10 text-muted-foreground",
            )}>
              {badges[item.badgeKey]!.count}
            </span>
          )}
        </Link>
        {hasChildren && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="rounded-md p-1.5 text-muted-foreground transition-colors duration-150 hover:bg-muted/60 hover:text-foreground"
            aria-label={open ? "Collapse section" : "Expand section"}
          >
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
      {hasChildren && open && (
        <div className="mt-0.5 space-y-0.5">
          {item.children!.map((c) => (
            <NavNode key={c.href} item={c} pathname={pathname} depth={depth + 1} badges={badges} />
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
      Dev
    </span>
  );
}
