import { redirect } from "next/navigation";
import { listDevUsers, loginAsDevUser } from "@/lib/auth/dev-login";
import { Button } from "@/components/ui/button";

export default async function LoginPage() {
  if (process.env.NODE_ENV === "production") redirect("/");

  const users = await listDevUsers();

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-8 p-8">
      <div>
        <h1 className="text-2xl font-semibold">ID-Ops — dev login</h1>
        <p className="mt-2 inline-block rounded-md bg-yellow-200/40 px-2 py-1 text-xs font-medium text-yellow-900">
          DEV ONLY — not for production
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          Pick a user. Every request routed from this session scopes RLS via
          <code className="mx-1 rounded bg-muted px-1 py-0.5 text-xs">app.firm_id = &lt;firm_id&gt;</code>
          inside <code className="mx-1 rounded bg-muted px-1 py-0.5 text-xs">withFirm()</code>.
        </p>
      </div>

      <div className="grid gap-3">
        {users.map((u) => (
          <form key={u.userId} action={loginAsDevUser}>
            <input type="hidden" name="userId" value={u.userId} />
            <input type="hidden" name="firmId" value={u.firmId} />
            <Button type="submit" variant="outline" className="h-auto w-full justify-between px-4 py-3 text-left">
              <span className="flex flex-col">
                <span className="font-medium">{u.userName}</span>
                <span className="text-xs text-muted-foreground">{u.firmName}</span>
              </span>
              <span className="text-xs text-muted-foreground">login →</span>
            </Button>
          </form>
        ))}
        {users.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No users seeded. Run <code className="rounded bg-muted px-1">pnpm db:seed</code>.
          </p>
        )}
      </div>
    </main>
  );
}
