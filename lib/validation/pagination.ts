import { z } from "zod";

/**
 * Cursor-based pagination. The cursor is an opaque base64 of
 * {createdAt, id}. Rows are ordered by (created_at DESC, id DESC), and
 * successive pages fetch rows strictly older than the cursor.
 */
export const CursorSchema = z
  .object({ createdAt: z.string(), id: z.string().uuid() })
  .strict();
export type Cursor = z.infer<typeof CursorSchema>;

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}

export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    return CursorSchema.parse(parsed);
  } catch {
    return null;
  }
}

export const PAGE_SIZE = 50;
