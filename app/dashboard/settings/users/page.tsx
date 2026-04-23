import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { UserCog, UserPlus } from "lucide-react";
import { sessionWithRole } from "@/lib/auth/with-permission";
import { hasPermission } from "@/lib/auth/permissions";
import { withFirm } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default async function UsersSettingsPage() {
  const s = await sessionWithRole().catch(() => null);
  if (!s) redirect("/login");
  if (!hasPermission(s, "USER_MANAGE")) {
    return (
      <div>
        <PageHeader title="Users" subtitle="Firm user management." />
        <ContentCard>
          <EmptyState
            icon={UserCog}
            title="Permission denied"
            description="Only the firm owner can manage users. Contact your owner if you need access changes."
          />
        </ContentCard>
      </div>
    );
  }

  const rows = await withFirm(s.firmId, (tx) =>
    tx.select({
      id: users.id, email: users.email, name: users.name, role: users.role,
      isActive: users.isActive, lastActiveAt: users.lastActiveAt,
      externalFirmName: users.externalFirmName,
      createdAt: users.createdAt,
    }).from(users).where(eq(users.firmId, s.firmId)).orderBy(desc(users.createdAt)),
  );

  return (
    <div>
      <PageHeader
        title="Users"
        subtitle={`${rows.length} user${rows.length === 1 ? "" : "s"} in ${s.firmName}. Invite flow ships in a later slice — for now, users are seeded.`}
        actions={
          <Button disabled title="Invite via email lands with Phase 4 auth integration.">
            <UserPlus className="mr-1 h-4 w-4" />Invite user (coming soon)
          </Button>
        }
      />

      <ContentCard>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last active</TableHead>
              <TableHead>Joined</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <div className="font-medium">{r.name}</div>
                  {r.externalFirmName && (
                    <div className="text-[11px] text-muted-foreground">External · {r.externalFirmName}</div>
                  )}
                </TableCell>
                <TableCell className="text-xs font-mono">{r.email}</TableCell>
                <TableCell><RoleBadge role={r.role} /></TableCell>
                <TableCell>
                  {r.isActive
                    ? <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">active</span>
                    : <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">inactive</span>
                  }
                </TableCell>
                <TableCell className="text-xs text-muted-foreground tabular-nums">
                  {r.lastActiveAt ? new Date(r.lastActiveAt).toLocaleString() : "—"}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground tabular-nums">
                  {new Date(r.createdAt).toLocaleDateString()}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ContentCard>
    </div>
  );
}

export function RoleBadge({ role }: { role: string }) {
  const cls = ({
    owner:              "bg-primary text-primary-foreground",
    senior_designer:    "bg-primary/20 text-primary",
    designer:           "bg-muted text-foreground",
    admin:              "bg-accent/25 text-accent-foreground",
    draftsperson:       "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    site_supervisor:    "bg-purple-500/15 text-purple-700 dark:text-purple-300",
    contractor_external:"bg-amber-500/20 text-amber-900 dark:text-amber-200",
  } as Record<string, string>)[role] ?? "bg-muted text-muted-foreground";
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${cls}`}>{role.replace("_", " ")}</span>;
}
