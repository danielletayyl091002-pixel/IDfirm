import { and, asc, desc, eq, ilike, or, sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { contracts, quotes, projects, clients } from "@/lib/db/schema";
import type { ContractStatus } from "@/lib/db/schema";

export type ContractListRow = {
  id: string;
  status: ContractStatus;
  signedAt: string | null;
  signedByName: string | null;
  currentValueCents: number;
  currentGstCents: number;
  termsVersion: string;
  createdAt: string;
  quoteId: string;
  projectId: string;
  projectName: string | null;
  clientId: string | null;
  clientName: string | null;
};

export type ContractSort =
  | "created_at:desc" | "created_at:asc"
  | "signed_at:desc" | "signed_at:asc"
  | "value:desc" | "value:asc";

export type ContractListOpts = {
  search?: string;
  status?: ContractStatus | "all";
  sort?: ContractSort;
};

export async function listContracts(
  firmId: string,
  opts: ContractListOpts = {},
): Promise<ContractListRow[]> {
  return withFirm(firmId, async (tx) => {
    const filters = [
      opts.status && opts.status !== "all" ? eq(contracts.status, opts.status) : undefined,
      opts.search
        ? or(
            ilike(projects.name, `%${opts.search}%`),
            ilike(clients.name, `%${opts.search}%`),
            ilike(contracts.signedByName, `%${opts.search}%`),
          )
        : undefined,
    ].filter(Boolean);

    const orderBy = (() => {
      switch (opts.sort) {
        case "created_at:asc": return [asc(contracts.createdAt)];
        case "signed_at:desc": return [desc(contracts.signedAt), desc(contracts.createdAt)];
        case "signed_at:asc":  return [asc(contracts.signedAt),  desc(contracts.createdAt)];
        case "value:desc":     return [desc(contracts.currentValueCents)];
        case "value:asc":      return [asc(contracts.currentValueCents)];
        case "created_at:desc":
        default:               return [desc(contracts.createdAt)];
      }
    })();

    const rows = await tx.select({
      id: contracts.id,
      status: contracts.status,
      signedAt: contracts.signedAt,
      signedByName: contracts.signedByName,
      currentValueCents: contracts.currentValueCents,
      currentGstCents: contracts.currentGstCents,
      termsVersion: contracts.termsVersion,
      createdAt: contracts.createdAt,
      quoteId: contracts.quoteId,
      projectId: quotes.projectId,
      projectName: projects.name,
      clientId: clients.id,
      clientName: clients.name,
    })
      .from(contracts)
      .innerJoin(quotes, eq(quotes.id, contracts.quoteId))
      .leftJoin(projects, eq(projects.id, quotes.projectId))
      .leftJoin(clients, eq(clients.id, projects.clientId))
      .where(filters.length ? and(...(filters as [])) : undefined)
      .orderBy(...orderBy);

    return rows.map((r) => ({
      ...r,
      signedAt: r.signedAt ? r.signedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  });
}

export async function countContractsByStatus(
  firmId: string,
): Promise<Record<ContractStatus, number>> {
  return withFirm(firmId, async (tx) => {
    const rows = await tx.select({
      status: contracts.status,
      n: dsql<number>`count(*)::int`,
    }).from(contracts).groupBy(contracts.status);
    const out: Record<string, number> = { draft: 0, sent: 0, signed: 0 };
    for (const r of rows) out[r.status] = r.n;
    return out as Record<ContractStatus, number>;
  });
}
