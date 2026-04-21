# ID-Ops

Back-office automation for Singapore interior design firms. Phase 1 scaffolding.

## Quick start

```bash
cp .env.example .env
# fill DATABASE_URL with your Neon connection string
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm test:rls
pnpm audit:phase1
```

## Scripts

| command | purpose |
| --- | --- |
| `pnpm dev` | Next.js dev server |
| `pnpm db:migrate` | Apply SQL migrations from `drizzle/migrations/` in order |
| `pnpm db:seed` | Seed Firm A and Firm B with overlapping-looking data |
| `pnpm test:rls` | Run the multi-firm RLS isolation test only |
| `pnpm test` | Run the full test suite |
| `pnpm audit:phase1` | Run all 7 Phase 1 gating checks |
| `pnpm lint` | ESLint; raw-SQL outside migrations is rejected here |

## The seven Phase 1 checks

1. RLS policies exist, FORCE ROW LEVEL SECURITY is on, no `USING (true)` shortcuts, test file exists
2. Every money column is integer cents (`moneyCents()` helper); schema file has no `numeric`/`decimal`/`real`/`double precision`/`float`
3. Every agent file < 300 lines and does not import sibling agents (deferred — no agents yet)
4. Every agent I/O uses a Zod schema + `.parse`/`.safeParse` (deferred — no agents yet)
5. No raw SQL outside `/drizzle/migrations` and `scripts/migrate.ts` (ESLint rule)
6. Seed script runs cleanly
7. Multi-firm RLS isolation test passes (cases 0, A, B, C, D, E, F, G + report_definitions bespoke)

## Auth abstraction

Phase 1 uses a GUC-based RLS scope. Every transaction sets `app.firm_id`; the `current_firm_id()` SQL function reads it. Swapping to Supabase `auth.jwt()` in Phase 2 is a one-function change:

1. Replace the body of `current_firm_id()` in a new migration.
2. Replace the body of `resolveCurrentFirmId()` in `lib/auth/current-firm.ts`.

Every RLS policy references `current_firm_id()` — never `current_setting()` directly — so no policy touches the swap.
