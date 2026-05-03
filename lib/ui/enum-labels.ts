/**
 * Centralised enum-to-display-label maps for UI rendering.
 *
 * Pattern: <DOMAIN>_<ENUM>_LABELS: Record<EnumType, string> — mirrors
 * existing maps in lib/permits/transitions.ts (PERMIT_STATUS_LABELS,
 * PERMIT_TYPE_LABELS) and lib/project-execution/phases.ts (PHASE_LABELS).
 *
 * Use this module any time the UI renders an enum value to the user.
 * Raw enum tokens leak technical detail (e.g. "phone_note" → "Phone call",
 * "fix_scheduled" → "Fix scheduled"). When in doubt: add a mapping here
 * and import; do not use status.replace(/_/g, " ") in components.
 */

// ─── Comms channel ────────────────────────────────────────────────────
// channel literal lives at app/dashboard/comms/* and lib/db/queries/comms.ts;
// it is not (yet) a Postgres enum, so the type lives here.
export type CommsChannel = "email" | "whatsapp" | "sms" | "phone_note" | "portal";

export const COMMS_CHANNEL_LABELS: Record<CommsChannel, string> = {
  email:      "Email",
  whatsapp:   "WhatsApp",
  sms:        "SMS",
  phone_note: "Phone call",
  portal:     "Portal",
};

// ─── Snake-case → Title Case fallback ─────────────────────────────────
// For places where a centralised label map doesn't exist yet, this is
// a safer default than `.replace(/_/g, " ")` because it also titlecases.
// Example: "fix_scheduled" → "Fix scheduled".
export function titleCaseSnake(s: string): string {
  if (!s) return s;
  return s
    .split("_")
    .map((part, i) => i === 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part)
    .join(" ");
}
