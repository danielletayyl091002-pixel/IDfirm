import { redirect } from "next/navigation";
import { Menu } from "lucide-react";
import { getDevSession, listDevUsers } from "@/lib/auth/dev-login";
import { DevUserSwitcher } from "@/components/dev-user-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { Sidebar, DevOnlyChip, type SidebarBadges } from "@/components/layout/sidebar";
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { countMyOverdue, countMyToday } from "@/lib/db/queries/tasks";
import { countPendingForUser } from "@/lib/db/queries/approvals";
import { countPermitsNeedingAttention } from "@/lib/db/queries/permits";
import { countExpiringComplianceForFirm } from "@/lib/db/queries/subcontractors";
import { listProjectsRequiringSubs } from "@/lib/db/queries/subcontractor-assignments";
import { countActiveDisputes } from "@/lib/db/queries/disputes-attention";
import { countSafetyAttention } from "@/lib/db/queries/workplace-incidents-attention";
import { listVIPAttention } from "@/lib/db/queries/client-lifecycle";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db/client";
import { users as usersTbl } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getDevSession();
  if (!session) redirect("/login");

  const users = process.env.NODE_ENV !== "production" ? await listDevUsers() : [];
  const isDev = process.env.NODE_ENV !== "production";

  // Load role once for the layout — used for sidebar gating and passed
  // down to pages that need permission decisions.
  const [roleRow] = await db.select({ role: usersTbl.role }).from(usersTbl).where(eq(usersTbl.id, session.userId));
  const role = roleRow?.role ?? "designer";
  const currentUser = { id: session.userId, role };

  // Fetch sidebar badges — overdue takes priority (red), else today count (emerald).
  const [
    overdue, today, pendingApprovals, permitsNeedingAttention,
    subsExpiringCompliance, subsUnassigned,
    activeDisputes, safetyAttention, vipAttentionItems,
  ] = await Promise.all([
    countMyOverdue(session.firmId, session.userId),
    countMyToday(session.firmId, session.userId),
    hasPermission(currentUser, "APPROVAL_VIEW_QUEUE")
      ? countPendingForUser(session.firmId, session.userId)
      : Promise.resolve(0),
    hasPermission(currentUser, "PERMIT_VIEW")
      ? countPermitsNeedingAttention(session.firmId)
      : Promise.resolve(0),
    hasPermission(currentUser, "SUBCONTRACTOR_VIEW")
      ? countExpiringComplianceForFirm(session.firmId, 30)
      : Promise.resolve(0),
    hasPermission(currentUser, "SUBCONTRACTOR_VIEW")
      ? listProjectsRequiringSubs(session.firmId).then((r) => r.length)
      : Promise.resolve(0),
    hasPermission(currentUser, "DISPUTE_VIEW")
      ? countActiveDisputes(session.firmId)
      : Promise.resolve(0),
    hasPermission(currentUser, "INCIDENT_REPORT")
      ? countSafetyAttention(session.firmId)
      : Promise.resolve(0),
    hasPermission(currentUser, "CLIENT_VIEW_ALL")
      ? listVIPAttention(session.firmId, { limit: 50 }).then((rows) => rows.length).catch(() => 0)
      : Promise.resolve(0),
  ]);
  const subsBadgeCount = subsExpiringCompliance + subsUnassigned;
  // Today badge = any action-required count > 0 (overdue tasks OR pending
  // approvals the user can review OR tasks due today). A rendered dot in
  // the sidebar signals the user should open the Today view.
  const todayActionCount = overdue + (hasPermission(currentUser, "APPROVAL_VIEW_QUEUE") ? pendingApprovals : 0);
  const badges: SidebarBadges = {
    today: todayActionCount > 0
      ? { count: todayActionCount, tone: overdue > 0 ? "red" : "emerald" }
      : undefined,
    myTasks: overdue > 0
      ? { count: overdue, tone: "red" }
      : today > 0
        ? { count: today, tone: "emerald" }
        : undefined,
    approvals: pendingApprovals > 0 ? { count: pendingApprovals, tone: "emerald" } : undefined,
    permits: permitsNeedingAttention > 0 ? { count: permitsNeedingAttention, tone: "red" } : undefined,
    subcontractors: subsBadgeCount > 0
      ? { count: subsBadgeCount, tone: subsExpiringCompliance > 0 ? "red" : "emerald" }
      : undefined,
    disputes: activeDisputes > 0 ? { count: activeDisputes, tone: "red" } : undefined,
    safety: safetyAttention > 0 ? { count: safetyAttention, tone: "red" } : undefined,
    clientPipeline: vipAttentionItems > 0
      ? { count: vipAttentionItems, tone: "emerald" as const }
      : undefined,
  };
  // Silence imports whose use depends on feature flags.
  void sessionWithRole;

  const sidebarFooter = (
    <div className="space-y-1.5 px-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold">{session.name}</div>
          <div className="truncate text-xs text-muted-foreground">{session.firmName}</div>
        </div>
        <ThemeToggle />
      </div>
      {isDev && (
        <div className="flex items-center justify-between gap-2">
          <DevOnlyChip />
          <DevUserSwitcher
            currentUserId={session.userId}
            currentUserName={session.name}
            currentFirmName={session.firmName}
            users={users}
          />
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Mobile top bar (hidden on md+) */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-2 border-b bg-background/80 px-4 backdrop-blur md:hidden">
        <Sheet>
          <SheetTrigger asChild>
            <Button size="icon" variant="ghost" aria-label="Open navigation">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 p-0">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SheetDescription className="sr-only">Main dashboard navigation</SheetDescription>
            <Sidebar footer={sidebarFooter} badges={badges} role={role} />
          </SheetContent>
        </Sheet>
        <span className="font-serif text-sm font-semibold">ID-Ops</span>
        <ThemeToggle />
      </header>

      <div className="flex min-h-screen md:min-h-[unset]">
        {/* Desktop sidebar — width via CSS variable --sidebar-w (240px default).
         * A future collapse-toggle can swap the var to e.g. 64px without touching markup. */}
        <div className="sticky top-0 hidden h-screen shrink-0 md:block" style={{ width: "var(--sidebar-w, 240px)" }}>
          <Sidebar footer={sidebarFooter} badges={badges} role={role} />
        </div>
        {/* Main content — breathing-room padding (px-8 py-6 desktop minimum). */}
        <main className="flex-1">
          <div className="mx-auto w-full max-w-[1400px] px-4 py-4 md:px-8 md:py-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
