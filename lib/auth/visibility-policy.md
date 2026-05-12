# Visibility Policy

Default: `firm_open` — all firm members see all firm data (clients,
quotes, invoices, leads, contracts, etc.) within their firm. RLS still
enforces cross-firm isolation absolutely.

## Why default to firm_open

SG small ID firms are typically 4-12 people and operate as a single
team. Designer-level partitioning is opt-in for larger firms via
`firms.visibility_model = 'designer_partitioned'`.

## Activation: designer_partitioned

When that flag flips, the following list queries will gain a
viewer-scope filter equivalent to the existing pattern in
`lib/db/queries/projects.ts` `listProjects`:

- `lib/db/queries/clients.ts` `listClients`
- `lib/db/queries/leads.ts` `listLeads`
- `lib/db/queries/quotes.ts` `listQuotes`
- `lib/db/queries/invoices.ts` `listInvoices`
- `lib/db/queries/contracts.ts` `listContracts`

Detail pages (`app/dashboard/{clients,quotes,leads,invoices,contracts}/[id]/page.tsx`)
will also need entity-level ACL (load the row, then assert the row is
visible to the viewer per the same scoping rules).

Currently `designer_partitioned` is reserved but **not implemented**.
Reading `firms.visibility_model` returns `firm_open` for every existing
row (default applied to all rows by migration `0025_visibility_policy.sql`).

## Reverting to designer_partitioned

The slice commit `multi-role-audit` records the activation steps when
pilot signal arrives. Quick summary:

1. Wire `getFirmVisibilityModel(firmId)` into the affected list queries.
2. When the model is `designer_partitioned`, add the viewer-scope filter
   (project-membership + creator + assignee union, mirroring `listProjects`).
3. Add entity-level ACL on the corresponding detail pages.
4. Update RLS test fixtures to cover both modes.
5. Bump verify-render to assert each list page degrades gracefully when
   the viewer has no scope hits.

## Permission table impact

- `CLIENT_VIEW_ASSIGNED` was removed in this slice — it was defined but
  never imported. Per-row scoping under `designer_partitioned` will be
  enforced at the query layer, not via a permission gate.
- `FINANCIALS_VIEW_OWN_PROJECTS` was also removed in this slice — it was
  superseded by `FINANCIALS_OWN_PROJECTS` in slice 3G-B.
- `CLIENT_VIEW_ALL` is retained as the gate for the privileged-only
  client-pipeline page (the VIP roll-up).
