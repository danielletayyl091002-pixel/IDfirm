import Link from "next/link";
import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted-foreground">{s.firmName}</p>
      </div>
      <nav className="flex gap-4 border-b text-sm">
        <Link href="/dashboard/settings/firm" className="border-b-2 border-transparent pb-2 hover:border-foreground">Firm profile</Link>
        <Link href="/dashboard/settings/agents" className="border-b-2 border-transparent pb-2 hover:border-foreground">Agent modes</Link>
        <Link href="/dashboard/settings/integrations" className="border-b-2 border-transparent pb-2 hover:border-foreground">Integrations</Link>
      </nav>
      <div>{children}</div>
    </div>
  );
}
