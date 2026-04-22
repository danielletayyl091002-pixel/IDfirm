import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listVendors, type VendorSort } from "@/lib/db/queries/vendors";
import { VendorsClient } from "./client";

const ALLOWED_SORTS: readonly VendorSort[] = ["created_at:desc", "created_at:asc", "name:asc", "name:desc"];

function coerceSort(raw: string | undefined): VendorSort {
  return (raw && (ALLOWED_SORTS as readonly string[]).includes(raw)) ? (raw as VendorSort) : "created_at:desc";
}

export default async function VendorsPage({
  searchParams,
}: { searchParams: Promise<{ q?: string; sort?: string; cursor?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const sort = coerceSort(sp.sort);
  const { rows, nextCursor } = await listVendors({
    firmId: s.firmId,
    search: sp.q?.trim() || undefined,
    sort,
    cursor: sp.cursor ?? null,
  });
  return (
    <VendorsClient
      initialRows={rows}
      nextCursor={nextCursor}
      hasPrev={Boolean(sp.cursor)}
      initialSearch={sp.q ?? ""}
    />
  );
}
