import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listMaterials, countMaterials } from "@/lib/db/queries/materials";
import { listLabor, countLabor } from "@/lib/db/queries/labor";
import { LibraryTabs } from "./library-tabs";

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string; category?: string; cursor?: string }>;
}) {
  const session = await getDevSession();
  if (!session) redirect("/login");

  const sp = await searchParams;
  const tab = sp.tab === "labor" ? "labor" : "materials";

  const [materials, materialsCount, labor, laborCount] = await Promise.all([
    listMaterials({
      firmId: session.firmId,
      search: sp.q?.trim() || undefined,
      category: sp.category?.trim() || undefined,
      cursor: tab === "materials" ? sp.cursor : undefined,
    }),
    countMaterials(session.firmId),
    listLabor({ firmId: session.firmId, cursor: tab === "labor" ? sp.cursor : undefined }),
    countLabor(session.firmId),
  ]);

  return (
    <>
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Library</h1>
          <p className="text-sm text-muted-foreground">
            {session.firmName} — materials &amp; labor rates, scoped to this firm via RLS.
          </p>
        </div>
      </div>
      <LibraryTabs
        initialTab={tab}
        searchQuery={sp.q ?? ""}
        category={sp.category ?? ""}
        materials={{ rows: materials.rows, nextCursor: materials.nextCursor, total: materialsCount }}
        labor={{ rows: labor.rows, nextCursor: labor.nextCursor, total: laborCount }}
      />
    </>
  );
}
