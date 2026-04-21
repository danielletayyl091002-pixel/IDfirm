/**
 * Persist (content, embedding) into memory_chunks, scoped by firm.
 * Gracefully skips when no embedding is available (null → skip row).
 */

import { sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { memoryChunks } from "@/lib/db/schema";

export type MemorySourceType = "quote" | "contract" | "project_note";

export async function storeMemory(firmId: string, entries: {
  sourceType: MemorySourceType;
  sourceId: string;
  content: string;
  embedding: number[] | null;
}[]): Promise<number> {
  const withEmbedding = entries.filter((e) => e.embedding && e.embedding.length > 0);
  if (withEmbedding.length === 0) return 0;
  await withFirm(firmId, async (tx) => {
    for (const e of withEmbedding) {
      await tx.insert(memoryChunks).values({
        firmId,
        sourceType: e.sourceType,
        sourceId: e.sourceId,
        content: e.content,
        embedding: e.embedding as number[],
      });
    }
  });
  return withEmbedding.length;
}

/** Count of chunks — used by verify scripts. */
export async function countMemory(firmId: string): Promise<number> {
  return withFirm(firmId, async (tx) => {
    const [r] = await tx.select({ n: dsql<number>`count(*)::int` }).from(memoryChunks);
    return r?.n ?? 0;
  });
}
