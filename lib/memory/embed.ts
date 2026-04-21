/**
 * Embedding generation. Wraps OpenAI text-embedding-3-small (1536 dims,
 * matches the pgvector(1536) column on memory_chunks). Returns null when
 * OPENAI_API_KEY is missing — callers must treat null as "skip memory"
 * rather than a hard failure, so the agent degrades gracefully in dev.
 */

export const EMBEDDING_DIMENSIONS = 1536;
const EMBEDDING_MODEL = "text-embedding-3-small";

export async function embedText(text: string): Promise<number[] | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  // Lazy import so the module compiles & runs without openai installed at type level.
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: key });
  const resp = await client.embeddings.create({ model: EMBEDDING_MODEL, input: text });
  const v = resp.data[0]?.embedding;
  if (!v || v.length !== EMBEDDING_DIMENSIONS) return null;
  return v;
}

export async function embedBatch(texts: string[]): Promise<(number[] | null)[]> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return texts.map(() => null);
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: key });
  const resp = await client.embeddings.create({ model: EMBEDDING_MODEL, input: texts });
  return texts.map((_, i) => {
    const v = resp.data[i]?.embedding;
    return v && v.length === EMBEDDING_DIMENSIONS ? v : null;
  });
}
