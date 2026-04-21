import { redirect } from "next/navigation";
import Link from "next/link";
import { getDevSession } from "@/lib/auth/dev-login";
import { listLeads } from "@/lib/db/queries/leads";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LeadsFilters } from "./leads-filters";

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; propertyType?: string; cursor?: string }>;
}) {
  const session = await getDevSession();
  if (!session) redirect("/login");
  const sp = await searchParams;

  const { rows, nextCursor } = await listLeads({
    firmId: session.firmId,
    search: sp.q?.trim() || undefined,
    status: sp.status && sp.status !== "all" ? sp.status : undefined,
    propertyType: sp.propertyType && sp.propertyType !== "all" ? sp.propertyType : undefined,
    cursor: sp.cursor ?? null,
  });

  return (
    <>
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Leads</h1>
          <p className="text-sm text-muted-foreground">
            {session.firmName} — web intake at <code className="rounded bg-muted px-1 py-0.5 text-xs">/intake/{session.firmName.toLowerCase().replace(/\s+/g, "-")}</code>
          </p>
        </div>
      </div>

      <LeadsFilters currentQ={sp.q ?? ""} currentStatus={sp.status ?? "all"} currentPropertyType={sp.propertyType ?? "all"} />

      <div className="mt-4 rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Created</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Property</TableHead>
              <TableHead>Budget</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Assigned to</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                  No leads yet.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</TableCell>
                <TableCell>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-muted-foreground">{r.email}</div>
                </TableCell>
                <TableCell className="capitalize">{r.propertyType ?? "—"}</TableCell>
                <TableCell>{r.budgetBand ?? "—"}</TableCell>
                <TableCell><StatusPill status={r.status} /></TableCell>
                <TableCell>{r.assignedToName ?? "—"}</TableCell>
                <TableCell className="text-right">
                  <Link href={`/dashboard/leads/${r.id}`} className="text-sm underline">Open</Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{rows.length} row{rows.length === 1 ? "" : "s"}</span>
        {nextCursor && (
          <Link
            href={`/dashboard/leads?${new URLSearchParams({
              ...(sp.q ? { q: sp.q } : {}),
              ...(sp.status ? { status: sp.status } : {}),
              ...(sp.propertyType ? { propertyType: sp.propertyType } : {}),
              cursor: nextCursor,
            }).toString()}`}
            className="underline"
          >
            Next page →
          </Link>
        )}
      </div>
    </>
  );
}

function StatusPill({ status }: { status: string }) {
  const color = ({
    new: "bg-blue-100 text-blue-900",
    qualified: "bg-green-100 text-green-900",
    quoted: "bg-amber-100 text-amber-900",
    won: "bg-purple-100 text-purple-900",
    lost: "bg-red-100 text-red-900",
  } as Record<string, string>)[status] ?? "bg-neutral-100 text-neutral-900";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${color}`}>{status}</span>;
}
