# Gap Hunt Audit — 2026-05-02

Walked through the 7 spec scenarios + free-form click-through as Alpha
Interiors **owner** on a fresh-seeded dev server (commit `7d0a356` —
clients-add slice). Used the headless preview to inspect routes,
buttons, dialogs, and empty states. No application code modified.

## Executive summary

- **Total gaps found**: 11
- **Critical** (blocks day-1 onboarding for a pilot firm): **4**
- **High** (workflow friction — works but takes too many clicks or hops): **3**
- **Medium** (polish but functional): **3**
- **Low** (nice-to-have): **1**

## Critical gaps

### C1. No `/dashboard/invoices` list page (404)
- **Scenario**: Owner wants to see every client invoice — issued, sent, paid, overdue.
- **Current state**: `/dashboard/invoices` returns 404. The only ways to see invoices are
  - per-project (`/dashboard/projects/[id]?tab=linked`) — one project at a time
  - `/dashboard/financials?tab=ar-aging` — buckets *unpaid* only, no view of paid history
  - `/dashboard/procurement/supplier-invoices` — that's bills the firm receives, not invoices the firm sends
- **What's missing**: a top-level invoices list with filters (status, client, project, date range), totals (issued YTD, paid YTD, outstanding), and action menu (mark paid, send reminder, download PDF). Sidebar entry under INSIGHTS or as a sibling of Quotes.
- **Fix complexity**: medium. Query (`listInvoices`) + page + sidebar entry + filters. ~250 LOC + verify.
- **Schema work**: none — `invoices` table fully exists since Phase 1.
- **Suggested slice**: `invoices-list`.

### C2. No `/dashboard/contracts` list page (404)
- **Scenario**: Owner wants to see every signed contract — original, variations, all clients.
- **Current state**: `/dashboard/contracts` returns 404. Contracts only visible per-project under Linked tab.
- **What's missing**: top-level contracts list with status (draft / sent / signed / cancelled), client + project context, value, signed date. Sidebar entry.
- **Fix complexity**: small. Query (`listContracts`) + page + sidebar entry. ~150 LOC + verify.
- **Schema work**: none — `contracts` table exists since Phase 1.
- **Suggested slice**: `contracts-list`.

### C3. No way to manually create a lead OR share the intake link
- **Scenario**: Owner takes a phone enquiry and wants to log it as a lead so the qualify→convert pipeline kicks in. OR pilot firm owner wants to grab the public intake URL to share with new prospects.
- **Current state**: `/dashboard/leads` has zero header actions (no "+ Add lead", no "Copy intake link"). Empty state ("No leads") has no CTA. The intake form exists at `/intake/[firmSlug]` (public), but there's no surface inside the dashboard exposing that URL or letting the owner create a lead row directly.
- **What's missing**:
  1. "+ Add lead" dialog mirroring the new clients-add pattern from commit `7d0a356`
  2. "Copy intake link" secondary action that copies `https://app.../intake/{firmSlug}` to clipboard
- **Fix complexity**: small (~150 LOC for both). Same shape as clients-add.
- **Schema work**: none — `leads` table + LEAD_CREATE permission likely exist; verify and add LEAD_CREATE if missing.
- **Suggested slice**: `leads-add` (combine both into one dialog header pair).

### C4. Owner cannot invite team members
- **Scenario**: Pilot firm onboards — owner needs to add 2–3 designers + 1 admin. Without this, the firm is locked into the seeded users, which doesn't survive prod.
- **Current state**: `/dashboard/settings/users` shows "**Invite user (coming soon)**" disabled button.
- **What's missing**: end-to-end invite flow — email invite, accept link, set password / OAuth, role assignment. Already a documented deferral from slice 3B but graduating to **critical for any pilot deployment**.
- **Fix complexity**: large. Email integration + invite tokens + accept page + role assignment UI + RLS for invite tokens.
- **Schema work**: extension (`user_invites` table likely already exists from 3B; verify).
- **Suggested slice**: `user-invite` (Phase 4 candidate — not blocker for internal demo but blocker for any external pilot).

## High gaps

### H1. Quote detail page has no status workflow buttons
- **Scenario**: Designer marks quote as sent / accepted; owner approves a quote in `pending_approval`; designer converts an accepted quote into an active project.
- **Current state**: On a quote in `pending_approval` as owner, the only buttons visible are `Add line / Tag / Add task / Add note`. **No Approve / Reject / Mark sent / Mark accepted / Convert to project**. Owner must navigate to `/dashboard/approvals` to approve, then to `/dashboard/projects/new` to convert. The path works but the discoverability is poor — every other entity (permits, defects, dlp, disputes, upsell) has inline status controls.
- **What's missing**: status-workflow action panel on quote detail, rendered per-status:
  - `draft` → "Mark sent" (gated QUOTE_SEND)
  - `sent` → "Mark accepted" / "Mark rejected"
  - `pending_approval` → "Approve" / "Reject" (gated APPROVAL_REVIEW; same actions as /approvals but inline)
  - `accepted` → "Convert to project" (links to /projects/new pre-filled with this quote)
  - `approved` → similar to accepted
- **Fix complexity**: medium. Status panel component + permission gates + reuse existing actions. ~200 LOC.
- **Schema work**: none.
- **Suggested slice**: `quote-actions`.

### H2. Today view rows lack inline action CTAs (except Approvals + Comms)
- **Scenario**: Owner opens Today view and sees "Permits needing attention: HDB Permit to Renovate · expires 2026-05-26". Wants to take action without navigating away.
- **Current state**: Approvals section has Approve / Reject inline; Unresponded comms has Mark replied / Open. **Permits / Subcontractor attention / Disputes attention / DLP activity / Client attention** sections show items as text with no action button — user has to click through to the entity page.
- **What's missing**: inline CTAs per row matching the Approvals pattern. Examples:
  - Permits expiring → "Renew" / "View"
  - Subcontractor compliance expiring → "Update" / "View"
  - DLP fixed defect awaiting closure → "Close defect"
  - Client attention stale VIP → "Log contact"
- **Fix complexity**: medium. Action wiring per section. ~250 LOC across 5 section components.
- **Schema work**: none — actions all exist.
- **Suggested slice**: `today-inline-actions`.

### H3. `phone_note` channel label exposed in compose UI
- **Scenario**: Designer logs a phone call. Channel dropdown shows "email · whatsapp · **phone_note**".
- **Current state**: Internal enum value leaked to UI.
- **What's missing**: human label "Phone call" rendered while keeping `phone_note` as the persistence value. Same fix would help across other dev-y enums leaking through (e.g., `executive_condominium` → "Executive Condominium (EC)").
- **Fix complexity**: small. Label map in compose dialog.
- **Schema work**: none.
- **Suggested slice**: roll into `today-inline-actions` polish or standalone `enum-labels`.

## Medium gaps

### M1. Project detail has 15 tabs in a flat row
- **Current state**: `Overview · Milestones · Permits · Subcontractors · Disputes · Linked · Documents · Job costing · Daily logs · DLP & defects · Touchpoints · Maintenance · Notes · Tasks · Activity`. Mobile users in particular will scroll horizontally a lot. Some tabs are project-life-cycle (Milestones, Daily logs, DLP+defects), some are financial (Job costing, Linked), some are post-handover relationship (Touchpoints, Maintenance), some are polymorphic (Notes, Tasks, Activity).
- **What's missing**: grouping (e.g., dropdown for the relationship/post-handover tabs) OR reordering by lifecycle. Suggested order: Overview → Milestones → Daily logs → Permits → Subcontractors → DLP & defects → Disputes → Documents → Job costing → Linked → Touchpoints → Maintenance → Notes → Tasks → Activity.
- **Fix complexity**: small (reorder) or medium (group with collapsible sub-nav).
- **Schema work**: none.
- **Suggested slice**: `project-tabs-reorder`.

### M2. Empty-state CTAs missing on filtered list views
- **Current state**: `/dashboard/leads?q=NOMATCH123` shows "No leads" with no "Clear filter" / "Add lead" CTA. Likely same on `clients`, `projects`, `quotes`, `documents` filtered-empty states.
- **What's missing**: every empty state (filtered OR truly empty) should have at least:
  - "Clear filters" link if any filter is set
  - "+ Add X" primary CTA if user has permission
- **Fix complexity**: small. Touch the existing `EmptyState` component callsites.
- **Schema work**: none.
- **Suggested slice**: roll into `today-inline-actions` polish or standalone `empty-states-cta`.

### M3. Financials tab not URL-deep-linkable
- **Current state**: `/dashboard/financials?tab=project-pnl` is ignored — tab state lives in client component, defaults to Cashflow. Sharing a link to a specific tab doesn't work.
- **What's missing**: read `?tab=` on mount; update on tab change. Same as project detail's tabbed router pattern (slice 3G).
- **Fix complexity**: small. ~30 LOC change in `financials/_tabs/tabs-client.tsx`.
- **Schema work**: none.
- **Suggested slice**: `financials-tab-deeplink`.

## Low gaps

### L1. Maintenance contract has no `title` column in actual schema
- **Observed when probing the DB directly**: `SELECT id, title FROM maintenance_contracts` errors with `column "title" does not exist`. The 3H-A.1 spec called for a `title` field but the migration ships service_types[] only. Not a blocker — UI works using service_types and frequency for display.
- **Fix complexity**: tiny if accepted as-is (drop title from spec); small if added (migration + UI).
- **Schema work**: extension (one column add) IF we want title.
- **Suggested slice**: defer; revisit on pilot feedback.

## Confirmed working flows

These all work cleanly end-to-end and don't need attention:

- ✅ **Add vendor** (`/dashboard/procurement/vendors`) — emerald "+ Add vendor" header button opens dialog with full form (UEN, GST, payment terms, contact)
- ✅ **Create project from scratch** (`/dashboard/projects/new`) — supports both "from accepted quote" and "blank" paths; clear helper text
- ✅ **Add client directly** (`/dashboard/clients`) — slice clients-add `7d0a356` shipped clean
- ✅ **Maintenance scheduling** (`/dashboard/clients/[id]?tab=maintenance`) — "+ New contract" + "Mark visited" inline per visit
- ✅ **Approvals queue** (`/dashboard/approvals`) — inline Approve / Reject works; designer cannot see; permission-gated correctly
- ✅ **Sidebar density + active state** (slice ca138cb) — 240px width, emerald-tint + left-border active state, badges show counts
- ✅ **Today view section coverage** — 12 distinct sections render with permission scoping; the data model is rich
- ✅ **Tier badges + filter** on `/dashboard/clients` — tier filter dropdown, sort by lifetime value, VIP attention callout
- ✅ **Project P&L variance sort** — Project P&L tab sorts by variance ASC (worst-first) by default
- ✅ **Comms phone-note channel** — supports logging inbound calls (label aside, see H3)

## Recommendations

### Suggested slice ordering (do C2 → C3 → C1 → H1 → H2 first)

1. **`contracts-list`** (C2) — smallest, single page + query + sidebar entry. Smoke-tests the pattern that the next two slices will repeat.
2. **`leads-add`** (C3) — owner can log inbound enquiries and share the intake URL. Two small UI additions, no schema. Unblocks the "owner just got a phone enquiry" flow.
3. **`invoices-list`** (C1) — bigger than C2 because filters + status workflow controls + reminder action are wanted, not just a table. After contracts-list lands, this can reuse the table + filter components.
4. **`quote-actions`** (H1) — addresses the most-friction-per-day workflow once invoices/contracts are listable. Closes the quote-lifecycle visibility gap.
5. **`today-inline-actions`** (H2) — biggest UX leverage but lower priority than the missing-list-view critical gaps. Folds in M2 (empty-state CTAs) and H3 (phone_note label) opportunistically.

### Defer until pilot feedback

- **C4 user-invite** — large, requires email infrastructure decisions, OAuth provider choice, invite-token expiry policy. Worth waiting until a pilot firm is signed and we know whether they want SSO, magic link, or password.
- **M1 project-tabs-reorder** — wait for users to tell us which tabs they actually open. Premature reorganization risks moving things to where the audit author wishes they were, not where users expect.
- **L1 maintenance title** — clarify with pilot if `title` adds value over service_types display.

### Gaps that may need user input

- C4 (user invite): which auth provider?
- M1 (tab order): pilot user testing
- The pattern of "today view items as info-only vs. inline-actionable" (H2) — the deferred deferred design call: how aggressive should inline-action surface be? Could clutter the dashboard if every row gets 2 buttons.

## Trust calibration

The audit deliberately tested as the **owner** role for the highest-permission view (most actions visible). Some gaps may be more severe for designer or admin roles where action visibility is narrower. Recommend a follow-up pass under designer role specifically when triaging quote-actions (H1), since designers spend more time in quote detail than owners do.

The verify-render guard (`f6877f0`) proved its value during this audit: I never had to wonder whether the rendered page was real or whether I was looking at a stale build artifact.
