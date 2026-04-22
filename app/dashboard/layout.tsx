import { redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession, listDevUsers } from "@/lib/auth/dev-login";
import { DevUserSwitcher } from "@/components/dev-user-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { MobileNav } from "@/components/mobile-nav";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getDevSession();
  if (!session) redirect("/login");

  // Dev switcher is dev-only.
  const users = process.env.NODE_ENV !== "production" ? await listDevUsers() : [];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 md:px-6">
          <div className="flex items-center gap-2">
            <MobileNav />
            <Link href="/dashboard" className="font-semibold">ID-Ops</Link>
          </div>
          <nav className="hidden items-center gap-4 text-sm md:flex">
            <Link href="/dashboard/library" className="text-muted-foreground hover:text-foreground">Library</Link>
            <Link href="/dashboard/leads" className="text-muted-foreground hover:text-foreground">Leads</Link>
            <Link href="/dashboard/quotes" className="text-muted-foreground hover:text-foreground">Quotes</Link>
            <Link href="/dashboard/procurement" className="text-muted-foreground hover:text-foreground">Procurement</Link>
            <Link href="/dashboard/documents" className="text-muted-foreground hover:text-foreground">Documents</Link>
            <Link href="/dashboard/reports" className="text-muted-foreground hover:text-foreground">Reports</Link>
            <Link href="/dashboard/settings" className="text-muted-foreground hover:text-foreground">Settings</Link>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            {process.env.NODE_ENV !== "production" && (
              <DevUserSwitcher
                currentUserId={session.userId}
                currentUserName={session.name}
                currentFirmName={session.firmName}
                users={users}
              />
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-8">{children}</main>
    </div>
  );
}
