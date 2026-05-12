# Multi-Role Audit — 2026-05-04

Workday simulation across all 6 ID-firm roles in the seeded Alpha Interiors
firm. Methodology: source review of the permission table + per-route
authorization patterns, browser walkthroughs as Owner / Site Supervisor /
Designer, mobile-viewport probes (390×844), and direct HTTP probes against
the running dev server using minted dev-cookies for each role.

## Executive summary

- **Roles tested**: 6 (Owner, Senior Designer, Designer, Admin, Draftsperson, Site Supervisor; External Contractor noted as schema-only).
- **Total findings**: 18.
  - Critical (blocks core role function or leaks firm data): 4
  - High (workflow friction at role level): 7
  - Medium (polish): 4
  - Permission misconfigurations: 2 (dead-code permissions)
  - Mobile-specific issues: 3
- **Roles severely under-served**: Draftsperson (no seeded user, no role-tailored flows, permissions are nearly read-only) and Site Supervisor (mobile-first role with the worst Today view and missing field-level write permissions).

---

## Per-role findings

### Owner

**Confirmed working flows**
- Today view aggregates approvals, milestones, unresponded comms, recent uploads, permits attention, subcontractor attention, disputes, financial alerts, client attention, DLP activity, and recent activity into one screen — strong daily landing surface.
- Inline Approve / Reject directly on the Today view's pending-approvals card — owner can clear the approval queue without navigating.
- "1 milestone needs signoff" → "Request signoff" button is right there with the milestone.
- Cashflow forecast, AR aging, concentration risk, designer performance all reachable via `/dashboard/financials` with deep-linkable tabs.
- VIP attention queue exists on `/dashboard/clients-pipeline`.

**No critical gaps** for the Owner — this role is the most well-served. Today view was clearly built owner-first.

**High**
- **O-H1. Greeting algorithm is a name-tokenizer**, not a real "first name" field. Logged in as `Alpha Interiors Pte Ltd Owner` produces "Good afternoon, Alpha" — the firm name. With seeded names like `Site Supervisor` it produces "Good afternoon, Site". Fragile when seeded users have role-as-name; will look fine for real users with proper first names but is the kind of detail pilot owners notice.
- **O-H2. No cross-role notification surface.** Owner sees pending approvals (good), but if a site supervisor reports an incident or raises a defect, owner sees it only by visiting `/dashboard/safety/incidents` or by it bubbling up under DLP activity. There's no unified "things that happened across the firm in the last 24h that need owner attention" stream beyond the recent-activity tail.

**Medium**
- **O-M1. Refresh button on Today view does a full page nav (`window.location.reload()`-ish)**, not an incremental data refresh. Minor, only matters when checking inboxes during the day.

---

### Senior Designer

**Confirmed working flows**
- Sees approvals queue on Today view (gated by `APPROVAL_VIEW_QUEUE`) — same surface as Owner for the approvals card.
- Can approve quotes (`QUOTE_APPROVE`), close DLP follow-ups except final close (DLP_CLOSE is owner-only — sensible), close defects (`DEFECT_CLOSE`), close disputes (`DISPUTE_CLOSE`).
- Same firm-wide visibility as Owner for client/project lists; can edit any project (`PROJECT_EDIT`).

**High**
- **SD-H1. Cannot release retention** even after a DLP closes — `DEPOSIT_RELEASE` is owner-only. Defensible (financial gravity) but for a senior who is effectively running the project end-to-end, having to ping the owner for the last release is a real friction point. Worth confirming with pilot.
- **SD-H2. Cannot edit client tier**. `CLIENT_TIER_OVERRIDE` is owner-only. Senior designers run client relationships day-to-day; bumping a satisfied client to "VIP" should be in their toolkit, with an audit trail.

**Medium**
- **SD-M1. No view of "their team's" workload distinct from their own.** Today view aggregates by viewer; there's no "designers I manage and their open task counts" cross-cut. For a senior managing 3 designers, this would be the headline metric.

---

### Designer

**Confirmed working flows**
- Today view shows Overdue / Due today tasks, milestones, recent uploads, permits attention, subcontractor attention, financial alerts, my work at a glance, client attention, recent activity — sized to a designer's day.
- Can draft quotes from scratch (`QUOTE_CREATE`), submit for approval, send portal link after approval.
- Can view & edit their own projects via `designer_if_owner` marker (PROJECT_EDIT, PROJECT_TRANSITION_PHASE, TOUCHPOINT_MANAGE, DEFECT_MANAGE, UPSELL_MANAGE).
- Can see their own project P&L via FINANCIALS_OWN_PROJECTS (but not other designers' performance comparisons — correctly gated).

**Critical**
- **D-C1. Horizontal data leak across firm.** Designer can see every client, quote, contract, invoice, lead — both in list pages and detail pages. Probed live against dev server logged in as Demo Designer:
  - `/dashboard/clients` → 19 client links visible (full firm)
  - `/dashboard/quotes` → entire firm visible
  - `/dashboard/invoices` → 12 invoice links visible
  - `/dashboard/contracts` → 3 contract links visible
  - `/dashboard/leads` → 3 lead links visible
  - Direct URL access to `/dashboard/clients/<another-clients-uuid>` → 200 OK with full detail
  - Direct URL access to `/dashboard/quotes/<another-quote>` → 200 OK including the public portal token
  
  `CLIENT_VIEW_ASSIGNED` permission is defined in `lib/auth/permissions.ts:63` but **never imported anywhere in the codebase** — dead code. Only `lib/db/queries/projects.ts` `listProjects` has a viewer-scoped filter; every other list query (clients, leads, quotes, invoices, contracts, subcontractors) returns all firm rows. Detail pages check only that the user is logged in + has the firm-wide permission. For a 4-person pilot firm, "designers see everything" may be intentional. For a 20-person firm with multiple project pods, this is a privacy and ops issue. Worth deciding policy explicitly before pilot rollout.

**High**
- **D-H1. Cannot add a material to library.** `LIBRARY_EDIT` excludes designer (owner / senior / admin only). Quoting a project hits a missing material → designer must DM owner or admin, wait, retry. Real friction. Suggested: allow designer to *propose* a material that needs senior approval before publish.
- **D-H2. No "my projects" filter in the projects list.** The list page shows all firm projects; designer must search or sort to find their own. The Today view "My work at a glance" surfaces them but the projects list itself is unfiltered.

**Medium**
- **D-M1. Quote inline actions added in slice 4 work, but there's no visible "Awaiting senior approval" state from the designer's side** — once they submit for approval, the quote disappears from their actionable surface. They'd have to refresh /dashboard/my-requests. Minor.

---

### Admin

**Confirmed working flows**
- INVOICE_EDIT, INVOICE_CANCEL (after schema-fixes slice), VENDOR_MANAGE, COMPLIANCE_WORKFLOWS, PAYMENT_RUN_CREATE/EXECUTE, INCIDENT_MOM_SUBMIT, WORK_PERMIT_EDIT all granted.
- Approvals queue scoped correctly: admin sees only `payment_run` approvals (not quotes) — matches the role's domain.
- Can view all clients/projects/financials but not edit projects (`PROJECT_EDIT` excludes admin) — sensible separation of duties.

**High**
- **A-H1. Today view has no "AR action" section sized for admin.** The Owner sees Financial Alerts (over-budget, AR overdue total). Admin's day is *primarily* AR follow-up + payment runs — but there is no "Invoices to chase today" / "Payment runs ready for execution" / "Supplier invoices waiting your match" Today section. Admin's Today view is functionally identical to a generic privileged view, not admin-tailored.
- **A-H2. No bulk-action surface for invoices.** AR aging is a report; chasing 8 overdue invoices means opening each, sending a manual reminder, marking as chased. No "select all overdue → send reminder" pattern exists. Slice opportunity.

**Medium**
- **A-M1. Supplier-invoice 3-way match exists** but is buried two levels deep in `/dashboard/procurement/supplier-invoices/[id]` — admin's Today view doesn't link to "supplier invoices needing match" specifically. The Procurement section in sidebar is the only entry point.

---

### Draftsperson

**Confirmed working flows**
- None can be confirmed — **the role has no seeded user.** `lib/auth/permissions.ts` references `draftsperson` in 7 permission allow-lists; `lib/db/schema.ts` includes it in the `user_role` enum; `scripts/seed.ts` does not create one. The only way to test the role's experience is to manually insert a draftsperson user via SQL. (External Contractor has the same gap but is documented as a separate flow.)

**Critical**
- **DR-C1. Role is a ghost.** Permissions defined: PROJECT_VIEW_ASSIGNED (read), PERMIT_VIEW (read), SUBCONTRACTOR_VIEW (read), DISPUTE_VIEW (read), TOUCHPOINT_VIEW (read), INCIDENT_REPORT (write), DEFECT_RAISE (write). That's it. A real draftsperson at an ID firm:
  - Produces drawings → would need DOCUMENT_VERSION_REPLACE (not granted) and DOCUMENT_FOLDER_MANAGE (not granted)
  - Attaches specs to projects → would need PROJECT_EDIT or at least project-scoped doc upload (not granted; `PROJECT_UPLOAD_DAILY_LOG` excludes them)
  - Contributes to BOQ items → would need LIBRARY_EDIT (not granted)
  - Is assigned tasks by designers → tasks system exists but draftsperson has no role-tailored Today view section
  - Reviews permit drawings → can view but cannot edit form
  
  Net: a draftsperson logging in today would see all the firm's data (same horizontal leak as designer) but can do almost nothing meaningful. The role is structurally a UI customer with the responsibilities of a clerk. Either (a) flesh out a real draftsperson workflow before pilot or (b) drop the role from the enum and stop pretending it exists.

**High**
- **DR-H1. No Today view section for "drawings I owe today"** or "permit form ready for my review" or any draftsperson-specific surface. Today view doesn't differentiate.

---

### Site Supervisor

**Confirmed working flows** (logged in as `Site Supervisor / Alpha Interiors Pte Ltd`)
- Today view loads with: Permits needing attention, Subcontractor attention, My work at a glance.
- `INCIDENT_INVESTIGATE` is granted (only role besides owner+senior with this) — matches their on-the-ground responsibility.
- `SUBCONTRACTOR_ASSIGN` granted — they can pull in additional trades if a project needs it.
- `WORK_PERMIT_VIEW` granted — they can see worker permit status onsite.

**Critical**
- **SS-C1. Cannot edit work permits.** `WORK_PERMIT_EDIT` is owner / senior_designer / admin only. The site supervisor is the person who physically checks worker IDs and permit cards on-site; they should be able to update `work_permit_status` from `pending_renewal` → `valid` (or flag a permit as no longer valid) when they verify a worker. Currently they can only view → must escalate to admin.
- **SS-C2. Cannot manage touchpoints.** `TOUCHPOINT_MANAGE` excludes site_supervisor. A supervisor onsite is the most likely person to log a "checked in with client at the site visit today" touchpoint. They can VIEW only.

**High**
- **SS-H1. Today view is sparse and missing site-specific sections.** Missing entirely:
  - "Daily logs you owe" (projects in execution phase without today's daily log)
  - "Workers on site today" (assignments active right now)
  - "Workers with permits expiring within 30 days" (subset of WORK_PERMIT_VIEW)
  - "Defects awaiting your investigation"
  - "Incidents you reported, status update needed"
  
  Today view's role gating treats site_supervisor as a non-privileged role and gives them only the generic project-scoped sections — but their job has its own information needs that aren't surfaced.
- **SS-H2. Cannot replace a document version.** `DOCUMENT_VERSION_REPLACE` excludes site_supervisor. If a revised drawing arrives onsite (printed, marked up, photographed), they can upload a new document but can't bump the existing drawing's version — meaning the project's "current drawing" stays stale. Workaround is to upload as new doc, which loses the version history.
- **SS-H3. Sidebar is desktop-shaped for a mobile-first role.** Site supervisor sees Library, Leads, Clients, Quotes, Contracts, Invoices, Procurement (with sub-nav), Reports — none of which they need. On the field on a phone, this clutter is real friction (sidebar opens via sheet, scroll past 18 items to reach Subcontractors).

**Medium**
- **SS-M1. Detail-page tabs on `/dashboard/projects/[id]` overflow horizontally on mobile.** The 15-tab strip scrolls but discoverability is poor — first tab visible is "Overview" but "Daily logs" / "DLP & Defects" / "Touchpoints" (the supervisor-relevant ones) require horizontal scroll.

---

## Cross-role handoff findings

Tested against the seeded data; verdicts based on what surfaces and which user actually sees the new state.

| Handoff | Verdict |
|---|---|
| Designer drafts quote → Senior approves | ✓ Works. Senior sees on Today view's "Approvals awaiting you" card with inline Approve/Reject. Designer doesn't get a notification when approved — they see it next time they open `/dashboard/my-requests` or the quote detail. **Friction**: no notification path. |
| Senior raises dispute → Owner needs to know | △ Partial. Owner sees disputes count on sidebar badge + "Disputes attention" Today section, but only if status is in the attention buckets (active / >7d unanswered / escalated). A newly-raised dispute that's still "raised" doesn't surface unless it sits past the threshold. |
| Site supervisor reports defect → Designer + Owner need to know | △ Partial. Designer (if assigned to project) sees it under their Today view's project context. Owner sees it only via DLP activity section if the project has an open DLP and the defect is in 'fixed' status. A 'reported' defect doesn't have a dedicated owner-level surface. |
| Admin cancels invoice → Designer who raised it | ✗ No notification. Audit trail visible only on the invoice detail's activity feed. Designer wouldn't know unless they happen to open that invoice. |
| Subcontractor compliance doc expires within 30d → who's alerted | ✓ Works. Owner / Senior / Admin (anyone with SUBCONTRACTOR_VIEW) see the expiring count on sidebar badge + "Subcontractor attention" Today section. **Site supervisor sees the same** (also has SUBCONTRACTOR_VIEW) but cannot act on it (no SUBCONTRACTOR_EDIT). |
| DLP closing soon → who acts | △ Partial. Owner sees DLP attention; admin sees DLP attention; but only owner can actually close (`DLP_CLOSE`). Senior designer sees it but cannot close — must escalate to owner. |
| VIP client touchpoint due → assigned designer + owner | △ Partial. Touchpoint-due-this-week appears on the assigned designer's Today view (via TOUCHPOINT_MANAGE designer_if_owner scope) and on owner / senior / admin's Today via the privileged path. Senior who isn't the project owner sees it via the privileged path; touchpoint completion requires designer_if_owner OR owner / senior / admin. So senior CAN actually complete it on the designer's behalf — that works. |

**Pattern**: notifications are entirely passive. Every handoff relies on the destination user opening Today view or the relevant detail page. There is no in-app notification system, no email digest, no badge increment beyond the static sidebar counts (which are computed at layout-render time, not push-style updates). For a single-firm pilot this is acceptable; for the next firm this will become the loudest complaint.

---

## Permission audit

### Misconfigurations / dead code

- **`CLIENT_VIEW_ASSIGNED`** (defined in `lib/auth/permissions.ts:63`, allow list = `["designer"]`) is **never imported anywhere in the codebase**. Greppable confirmation: the only references to `CLIENT_VIEW_*` are `CLIENT_VIEW_ALL` (used in 3 places). The permission is dead — designer's intended client visibility scoping is not enforced. See finding D-C1.
- **`FINANCIALS_VIEW_OWN_PROJECTS`** (defined `:36`, allow list = `["designer"]`) is **never imported**. Replaced in practice by `FINANCIALS_OWN_PROJECTS` from slice 3G-B which has the actual gate at the page + sidebar level. Old permission is leftover.

### Permission gates that show "denied" instead of hiding the button

Spot-checked but did not find UI rendering an action button to a user who cannot perform it. Most actions are gated server-side via `requirePermission` AND hidden client-side via `hasPermission` checks at the parent component. Approve/Reject on the today-view approval card is correctly hidden when the viewer is a designer (the entire "Approvals awaiting you" section is skipped because `listPendingApprovalsForRole` returns `[]` for designer/draftsperson/site_supervisor/contractor_external).

### Permission gates that work as intended (calibrating trust)

- `DLP_CLOSE` owner-only → senior designer sees DLP card but no Close button.
- `DEPOSIT_RELEASE` owner-only → enforced.
- `USER_MANAGE`, `FIRM_SETTINGS_EDIT` owner-only → settings sub-nav for Users hidden from non-owners.
- `FINANCIALS_DESIGNER_PERFORMANCE` owner-only → designers don't see each other's margins.
- `APPROVAL_VIEW_QUEUE` excludes designers → /dashboard/approvals not in their sidebar.
- `SUBCONTRACTOR_BLACKLIST` owner-only → blacklist action hidden in subcontractor detail for non-owners.

---

## Mobile audit (390×844, iPhone-class)

### Site Supervisor flow on mobile (the most field-mobile role)

- **Mobile top bar** (hamburger / wordmark / theme toggle) is clean and stays sticky.
- **Today view** stacks sections cleanly. Hero pill row wraps to 2 lines and one item ("milestones nee...") truncates at this viewport width.
- **Greeting line** "Good afternoon, Site" — fragile (see O-H1).
- **Sidebar sheet** opens via hamburger; renders all 18 items. Field user has to scroll to reach Subcontractors / Safety. Not role-filtered.
- **Project detail tabs** (15 of them) overflow horizontally and scroll, but Daily Logs / DLP & Defects / Touchpoints (the supervisor-relevant tabs) are buried 6+ tabs deep.
- **Daily log entry** (when finally reached) — usable on phone but has a rich textarea and photo-attachment that's not field-optimised (no "Take photo" intent vs. "Upload from gallery" affordance).

### Tables

The recurring mobile pain point. Tables don't horizontally scroll cleanly at 390px:
- `/dashboard/procurement/purchase-orders` — CREATED column overflows; date timestamps wrap weirdly
- `/dashboard/invoices` — type + status pills survive but money columns cramped
- `/dashboard/clients` — last-interaction column overflows

A "card view" for mobile would solve this for every list page. Not yet built.

### Touch targets

Buttons use `h-7` to `h-9` — borderline for iPhone. Apple HIG recommends 44pt minimum. Inline action icons at `h-7 w-7` (28px) are below threshold. Most-used buttons (Approve, Mark accepted, Cancel) at `h-9` (36px) are usable but tight.

---

## Recommendations

### Top 5 fixes by impact

1. **Decide policy on horizontal data visibility (D-C1)** before pilot. Either:
   - (a) Wire `CLIENT_VIEW_ASSIGNED` for real: designer's `listClients` / detail page filters to their own projects' clients only. Same pattern for quotes, invoices, leads. ~1 day for the query layer + viewer-filter pattern from `listProjects`.
   - (b) Document explicitly that "all firm members see all firm data" and accept the risk for small pilot firms. Drop `CLIENT_VIEW_ASSIGNED` from permission table.
2. **Resolve Draftsperson role (DR-C1)**: either flesh it out (LIBRARY_EDIT, DOCUMENT_VERSION_REPLACE, project doc upload, permit form edit on assigned projects, draftsperson-tailored Today section) or drop the role from the enum. Current state pretends to support a role it doesn't actually serve.
3. **Site Supervisor field-write permissions (SS-C1, SS-C2)**: grant WORK_PERMIT_EDIT and TOUCHPOINT_MANAGE to site_supervisor for projects where they're the supervisor (use the `designer_if_owner`-style marker, generalised). Field role needs field-write access.
4. **Site Supervisor Today view sections (SS-H1)**: Daily logs you owe / Workers on site / Permit-expiring workers / Defects to investigate. Today view query already has the role-aware structure — adding 4 sections behind a `if (role === "site_supervisor")` branch is small.
5. **Sidebar role filtering (D-H2 / SS-H3)**: hide commercially-irrelevant items from non-privileged roles. Site supervisor doesn't need Library / Quotes / Contracts / Invoices / Procurement / Reports in their sidebar. Designer doesn't need Procurement / supplier-invoices / payment-runs.

### Defer until pilot feedback

- O-H1 greeting algorithm — pilot users will have real first names and probably never notice.
- O-H2 unified cross-role notification stream — Today view is good enough until we have a 2nd firm.
- A-H1 admin-tailored Today view — wait to see what the actual admin asks for on day 3.
- D-H1 designer can't add to library — pilot may say "actually I want owner to gate this".

### Patterns suggesting deeper architectural issues

- **Notifications are entirely pull-based.** Every handoff relies on the destination opening a page. As soon as 2 firms with 5+ users each are using this, the loudest complaint will be "I didn't know X happened until I happened to look." A push notification stream (in-app badge + optional email digest) is unbuilt and is the next architectural slice after pilot signal.
- **Authorization is permission-based but not entity-scoped on detail pages.** Every detail page checks "is this user logged in + does their role have permission?" but never "is this user authorized for THIS specific entity?" Permission table conflates "can do action" with "can see entity." For a role like designer where intent is row-level scoping, this gap matters.
- **Today view is owner-first by default.** Other roles get truncated subsets of the same sections. Long-term the right shape is per-role Today templates, not gating sections of a generic template.

### Roles noticeably under-served

- **Draftsperson** — most under-served, see DR-C1. Genuinely cannot use the product to do their job.
- **Site Supervisor** — second most under-served. They have field-relevant view permissions but no field-write permissions for their own job (work permits, touchpoints, document versions). Their Today view is sparse. Mobile, where they live, has unresolved table issues.

External Contractor was not exercised in this audit — schema supports it (`contractor_external` in user_role enum, `contractor_project_access` table, project_access_list scoping in `listProjects`) but no public-facing flow was probed. Worth a separate audit before any external contractor is invited.

---

## Confirmed working flows (calibration)

These work smoothly — not just route-renders but actual end-to-end task completion:

**Owner**: Today view → Approve quote inline → quote moves to approved → ready to send. Verified.
**Owner**: `/dashboard/financials?tab=cashflow` → 90-day forecast renders with chart + stat cards. Verified in slice 4.
**Senior Designer**: Approval queue gating works correctly — sees only quotes pending approval, not designer's own drafts.
**Designer**: Draft quote → submit for approval → status moves to pending_approval, frozen for edit. Verified.
**Designer**: Today view "Overdue tasks" + "Due today" surface their own tasks with checkbox-to-complete inline.
**Admin**: `/dashboard/invoices` → click overdue invoice → record partial payment dialog → balance updates → mark paid in full → status flips to paid. Verified in schema-fixes slice.
**Admin**: `/dashboard/procurement/payment-runs` → can create and execute. PAYMENT_RUN_APPROVE owner-gate enforced.
**Site Supervisor**: Login works; Today view loads (sparsely); can navigate to assigned project. Sees subcontractor attention badge.
**All roles**: Sidebar permission gating for top-level items works (Approvals hidden from designer, Financials hidden from supervisor, etc.) — what's missing is the *next* layer of role-tailoring inside the items they DO see.

---

## Appendix — methodology notes

- Source code reviewed: `lib/auth/permissions.ts`, `lib/db/queries/today-view-queries.ts` (role visibility logic), `lib/db/queries/projects.ts` (only list query with viewer filter), `lib/db/queries/{leads,clients,invoices,quotes,contracts,subcontractors}.ts` (none have viewer filters), `components/layout/sidebar.tsx` (permission gating per nav item), `app/dashboard/{clients,quotes,leads,invoices}/[id]/page.tsx` (no entity-level ACL).
- Live HTTP probes: `/dashboard/{clients,quotes,leads,invoices,contracts}` and detail pages, with a freshly-minted designer dev cookie. All returned 200.
- Browser walkthroughs: Owner Today view, Site Supervisor Today view + sidebar audit, Designer Today view + mobile viewport at 390×844.
- DB inspection: confirmed Firm A has 6 seeded users (no `draftsperson`).
- Audit:phase1 still 9/9; verify-render still 25/25; no application code was modified during this audit.

---

## Slice multi-role-audit — fix log (2026-05-04)

This audit drove a single follow-up slice. What was closed and what was
explicitly deferred is recorded below; the slice commit body is the
source of truth for the per-finding diff.

### Closed (Wave A — mechanical)

- **A1 / SS-C1 / SS-C2 / SS-H2** — site supervisor field-write
  permissions. Introduced `supervisor_if_assigned` marker (mirrors
  `designer_if_owner`); WORK_PERMIT_EDIT granted firm-wide to
  site_supervisor (workers list isn't project-scoped); TOUCHPOINT_MANAGE
  + DOCUMENT_VERSION_REPLACE granted via supervisor_if_assigned. Touchpoint
  server actions resolve project scope before gating. Document replace
  + UI gates resolve project scope from the doc's associated project.
- **A2 / dead permission cleanup** — removed `CLIENT_VIEW_ASSIGNED` and
  `FINANCIALS_VIEW_OWN_PROJECTS` (defined but never imported). Permission
  count dropped from 87 to 85.
- **A3 / M1** — Today hero pill row uses `grid grid-cols-2 sm:flex` so
  "milestones need signoff" no longer truncates at 390px.
- **A3 / M2** — procurement sub-nav switched to `overflow-x-auto
  whitespace-nowrap` so it scrolls horizontally instead of wrapping.
- **A3 / M3** — Table component now wraps in `overflow-x-auto` with
  `min-w-[640px]` on the inner table, giving every list page a horizontal
  scroll affordance at narrow viewports (chosen over a per-page mobile
  card refactor for slice scope).
- **A4 / O-M1** — Today refresh button switched from full navigation
  (`<Link href="/dashboard/today">`) to client-side `router.refresh()`.

### Closed (Wave B — policy with explicit defaults)

- **B1 / D-C1** — visibility model column added to firms with default
  `firm_open` (see `lib/auth/visibility-policy.md`). Designer
  partitioning is reserved but not implemented; pilot signal will drive
  activation. Existing firm-scoped RLS continues to enforce cross-firm
  isolation absolutely.
- **B2 / DR-C1 / DR-H1** — draftsperson seeded per firm
  (`draftsperson@<slug>.local` / "Demo Draftsperson"); a new
  "Drawings & specs" Today section surfaces drawing/spec tasks +
  drawings-folder document counts on visible projects. Granted firm-wide
  DOCUMENT_VERSION_REPLACE (default firm_open visibility — per-project
  scoping deferred until designer_partitioned is activated).

### Deferred (Wave C — pilot-signal driven)

- **O-H2** — unified cross-role notification stream → Phase 4
  (notifications architecture).
- **O-H1** — greeting algorithm — pilot users have real first names;
  pilot signal will tell us if it matters.
- **A-H1** — admin-tailored Today view tuning → wait for actual admin to
  surface needs after pilot day 3.
- **A-H2** — invoice bulk-action surface (select all overdue → send
  reminder) → wait for AR-chaser admin signal.
- **D-H1** — designer can't add to library → defer policy question;
  firms differ on whether to gate via senior approval.
- **D-H2** — "my projects" filter on projects list — user can already
  surface via Today view "My work at a glance"; defer until pilot
  reports it's friction.
- **SD-H1** — senior cannot release retention → defer (DEPOSIT_RELEASE
  is owner-only by financial-gravity policy choice).
- **SD-H2** — senior cannot edit client tier → defer
  (CLIENT_TIER_OVERRIDE owner-only is policy choice).
- **SD-M1** — senior team-view of designers' workload → wait for pilot
  input on multi-designer firms.
- **SS-H1** — site-supervisor Today view sections (daily logs you owe /
  workers on site / permit-expiring / defects to investigate) → wait for
  pilot supervisor to confirm shape before building 4 sections.
- **SS-H3** — sidebar role filtering → defer until pilot supervisor
  confirms which items are friction vs. occasional reference.
- **SS-M1** — project-detail 15-tab strip on mobile → mitigated by A3
  horizontal scroll fix.
- **SS-M2** — daily log "Take photo" intent vs. gallery → field-mobile
  capture UX is its own slice; defer.
- **D-M1** — "Awaiting senior approval" state visible to designer →
  minor; designer can refresh `/dashboard/my-requests` for now.

### Deferred draftsperson workflows (DR-* appendix)

The B2 "minimum surface" closes DR-C1 and DR-H1 by giving the role a
seeded user, a Today section, and document version-replace rights. The
following deeper workflows are recorded for future slices:

- **Drawing ↔ spec linkage (formal model).** No relation table yet;
  drawings and specs are both `documents` rows distinguished only by
  folder placement. A formal `drawing_id ↔ spec_id` table would unlock
  spec-version-against-drawing-version reconciliation.
- **Drawing approval workflow.** Approval table currently models
  quote / variation / payment_run / library_*; no drawing_revision
  approval kind exists. Pending pilot ask before designing the state
  machine.
- **Drawing markup tools.** Currently the only annotation surface is
  `notes`. Mobile-friendly draw-on-image markup is its own slice.
- **Draftsperson task type / assignment.** Tasks have no role-specific
  type; the heuristic "title contains 'drawing' or 'spec'" is the
  best-effort matcher in `lib/db/queries/today-view-draftsperson.ts`.
  A formal draftsperson task subtype would let dispatch flow from
  designer → draftsperson cleanly.

### Revert / activation paths

- **B1 visibility_model**: see `lib/auth/visibility-policy.md`. Revert =
  drop column via a follow-up migration; activate `designer_partitioned`
  by wiring `getFirmVisibilityModel(firmId)` into the affected list
  queries + adding entity-level ACL on detail pages.
- **B2 draftsperson DOCUMENT_VERSION_REPLACE**: revert by removing
  `"draftsperson"` from the DOCUMENT_VERSION_REPLACE allow list in
  `lib/auth/permissions.ts`; activate per-project scoping by switching
  the grant to `SUPERVISOR_IF_ASSIGNED` (or a new
  `DRAFTSPERSON_IF_ASSIGNED` marker) once designer_partitioned ships.
