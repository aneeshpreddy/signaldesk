// Minimal Gemini REST client (no SDK): embeddings + JSON-schema structured generation.

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export const GEMINI_MODEL = () => process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
export const EMBED_MODEL = () => process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";

export class LlmStats {
  calls = 0;
  embedCalls = 0;
  errors: string[] = [];
}

function key() {
  const k = process.env.GEMINI_API_KEY;
  if (!k) throw new Error("GEMINI_API_KEY is not set");
  return k;
}

async function post(path: string, body: unknown, attempt = 0): Promise<unknown> {
  const r = await fetch(`${BASE}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key() },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (r.ok) return r.json();
  const text = await r.text();
  if ((r.status === 429 || r.status >= 500) && attempt < 2) {
    // Honour the server's suggested retry delay when it gives one (capped).
    const m = text.match(/"retryDelay":\s*"(\d+)s"/);
    const wait = Math.min(m ? Number(m[1]) * 1000 : 4000 * (attempt + 1), 20000);
    await new Promise((res) => setTimeout(res, wait));
    return post(path, body, attempt + 1);
  }
  throw new Error(`Gemini ${r.status}: ${text.slice(0, 200)}`);
}

export async function embed(texts: string[], dim: number, stats: LlmStats): Promise<number[][]> {
  const out: number[][] = [];
  const model = EMBED_MODEL();
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);
    stats.embedCalls++;
    const data = (await post(`models/${model}:batchEmbedContents`, {
      requests: batch.map((t) => ({
        model: `models/${model}`,
        content: { parts: [{ text: t }] },
        taskType: "CLUSTERING",
        outputDimensionality: dim,
      })),
    })) as { embeddings: { values: number[] }[] };
    for (const e of data.embeddings) out.push(normalize(e.values));
  }
  return out;
}

export async function generateJson<T>(
  system: string,
  prompt: string,
  schema: Record<string, unknown>,
  stats: LlmStats,
): Promise<T> {
  stats.calls++;
  const data = (await post(`models/${GEMINI_MODEL()}:generateContent`, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: schema,
    },
  })) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Gemini returned non-JSON: ${text.slice(0, 160)}`);
  }
}

export function normalize(v: number[]): number[] {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}

/** Cosine similarity for already-normalised vectors. */
export function cosine(a: number[], b: number[]): number {
  let s = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) s += a[i] * b[i];
  return s;
}
