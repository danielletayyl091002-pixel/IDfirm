/**
 * Escape user-supplied text before ANY template substitution. One shared
 * function — PDF, portal preview, email body, anywhere.
 */
const MAP: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export function escape(input: unknown): string {
  if (input === null || input === undefined) return "";
  return String(input).replace(/[&<>"]/g, (c) => MAP[c]!);
}
