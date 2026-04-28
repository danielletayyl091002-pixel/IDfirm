/**
 * Job costing — pure SQL aggregations against existing tables.
 *
 * All functions take a transaction (Tx) so callers run them inside withFirm.
 * Returns are integer cents. Computations are read-only.
 */

import { sql as dsql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";

export type CostBreakdown = {
  materialsCents: number;
  laborCents: number;
  subcontractorCents: number;
  supplierCents: number;
  total: number;
};

export type PhaseBurn = {
  phase: string;
  costCents: number;
  startedAt: string | null;
  endedAt: string | null;
};

/** Quoted revenue = sum(total_cents) of accepted quotes (original + variation) for the project. */
export async function computeQuotedRevenue(tx: Tx, projectId: string): Promise<number> {
  const r = await tx.execute(dsql`
    SELECT COALESCE(SUM(total_cents), 0)::bigint AS v
      FROM quotes
     WHERE project_id = ${projectId}
       AND status IN ('accepted')`) as unknown as Array<{ v: string | number }>;
  return Number(r[0]?.v ?? 0);
}

/** Actual revenue = sum(amount_cents) of paid invoices for the project. */
export async function computeActualRevenue(tx: Tx, projectId: string): Promise<number> {
  const r = await tx.execute(dsql`
    SELECT COALESCE(SUM(total_cents), 0)::bigint AS v
      FROM invoices
     WHERE project_id = ${projectId}
       AND status = 'paid'`) as unknown as Array<{ v: string | number }>;
  return Number(r[0]?.v ?? 0);
}

/**
 * Quoted cost = sum(qty × unit_cost) for materials referenced in line items
 * + sum(qty × unit_cost for category='labor') as a fallback if no source_material.
 *
 * Materials cost: use source_material.unit_cost_cents when present.
 * Labor cost: line items with category='labor' contribute their total_cents.
 */
export async function computeQuotedCost(
  tx: Tx,
  projectId: string,
): Promise<{ materialsCents: number; laborCents: number; total: number }> {
  const r = await tx.execute(dsql`
    WITH q AS (
      SELECT id FROM quotes WHERE project_id = ${projectId} AND status = 'accepted'
    )
    SELECT
      COALESCE(SUM(CASE WHEN qli.source_material_id IS NOT NULL
        THEN qli.qty * mi.unit_cost_cents END), 0)::bigint AS mat,
      COALESCE(SUM(CASE WHEN lower(qli.category) = 'labor'
        THEN qli.total_cents END), 0)::bigint AS lab
      FROM quote_line_items qli
      JOIN q ON q.id = qli.quote_id
      LEFT JOIN material_items mi ON mi.id = qli.source_material_id`) as unknown as Array<{ mat: string | number; lab: string | number }>;
  const mat = Number(r[0]?.mat ?? 0);
  const lab = Number(r[0]?.lab ?? 0);
  return { materialsCents: mat, laborCents: lab, total: mat + lab };
}

/**
 * Actual cost = paid/matched supplier invoices (via PO.project_id) +
 * completed subcontractor assignment commitments.
 */
export async function computeActualCost(
  tx: Tx,
  projectId: string,
): Promise<{ supplierCents: number; subcontractorCents: number; supplierPaidCents: number; total: number }> {
  const sup = await tx.execute(dsql`
    SELECT
      COALESCE(SUM(si.total_cents) FILTER (WHERE si.status IN ('paid','matched','approved')), 0)::bigint AS inv,
      COALESCE(SUM(si.total_cents) FILTER (WHERE si.status = 'paid'), 0)::bigint AS paid
      FROM supplier_invoices si
      JOIN purchase_orders po ON po.id = si.po_id
     WHERE po.project_id = ${projectId}`) as unknown as Array<{ inv: string | number; paid: string | number }>;
  const supplierCents = Number(sup[0]?.inv ?? 0);
  const supplierPaidCents = Number(sup[0]?.paid ?? 0);

  const subRows = await tx.execute(dsql`
    SELECT COALESCE(SUM(COALESCE(agreed_rate_cents, 0)), 0)::bigint AS v
      FROM subcontractor_project_assignments
     WHERE project_id = ${projectId}
       AND status = 'completed'`) as unknown as Array<{ v: string | number }>;
  const subcontractorCents = Number(subRows[0]?.v ?? 0);

  return {
    supplierCents,
    subcontractorCents,
    supplierPaidCents,
    total: supplierCents + subcontractorCents,
  };
}

/** Group costs by phase using project_phase_transitions windows. */
export async function computePhaseBurn(tx: Tx, projectId: string): Promise<PhaseBurn[]> {
  const phases = await tx.execute(dsql`
    SELECT to_phase AS phase, transitioned_at
      FROM project_phase_transitions
     WHERE project_id = ${projectId}
     ORDER BY transitioned_at ASC`) as unknown as Array<{ phase: string; transitioned_at: string }>;
  if (phases.length === 0) return [];

  const out: PhaseBurn[] = [];
  for (let i = 0; i < phases.length; i++) {
    const p = phases[i]!;
    const next = phases[i + 1];
    const startedAt = p.transitioned_at;
    const endedAt = next?.transitioned_at ?? null;
    const r = await tx.execute(dsql`
      SELECT COALESCE(SUM(si.total_cents), 0)::bigint AS v
        FROM supplier_invoices si
        JOIN purchase_orders po ON po.id = si.po_id
       WHERE po.project_id = ${projectId}
         AND si.status IN ('paid','matched','approved')
         AND si.invoice_date >= ${startedAt}::timestamptz
         AND (${endedAt}::timestamptz IS NULL OR si.invoice_date < ${endedAt}::timestamptz)`) as unknown as Array<{ v: string | number }>;
    out.push({ phase: p.phase, costCents: Number(r[0]?.v ?? 0), startedAt, endedAt });
  }
  return out;
}
