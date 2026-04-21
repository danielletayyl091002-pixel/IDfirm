/**
 * Cosine-similarity retrieval from memory_chunks. Uses pgvector's <=>
 * operator (cosine distance). Returns [] when no embedding is available
 * (OPENAI_API_KEY missing) — the agent still runs, just without hints.
 */

import { sql as dsql } from "drizzle-orm";
import { withFirm } from "@/lib/db/client";
import { memoryChunks } from "@/lib/db/schema";
import { embedText } from "./embed";

export type MemoryHit = {
  id: string;
  sourceType: string;
  sourceId: string;
  content: string;
  distance: number;
};

export async function retrieveRelevant(firmId: string, queryText: string, k = 5): Promise<MemoryHit[]> {
  const queryEmbedding = await embedText(queryText);
  if (!queryEmbedding) return [];
  return withFirm(firmId, async (tx) => {
    // pgvector cosine distance operator <=> sorts nearest-first.
    const vecLiteral = `[${queryEmbedding.join(",")}]`;
    const rows = await tx
      .select({
        id: memoryChunks.id,
        sourceType: memoryChunks.sourceType,
        sourceId: memoryChunks.sourceId,
        content: memoryChunks.content,
        distance: dsql<number>`embedding <=> ${vecLiteral}::vector`,
      })
      .from(memoryChunks)
      .orderBy(dsql`embedding <=> ${vecLiteral}::vector`)
      .limit(k);
    return rows.map((r) => ({
      id: r.id,
      sourceType: r.sourceType,
      sourceId: r.sourceId,
      content: r.content,
      distance: Number(r.distance),
    }));
  });
}
