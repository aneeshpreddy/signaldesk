// Minimal Gemini REST client (no SDK): embeddings + JSON-schema structured generation.

const BASE = "https://generativelanguage.googleapis.com/v1beta";

// Checked 2026-12-10: gemini-2.5-* is closed to new keys; 3.5-flash-lite works with JSON schema.
export const GEMINI_MODEL = () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
// Used when the primary model is overloaded (503) or unavailable (404).
export const GEMINI_FALLBACK_MODEL = () => process.env.GEMINI_FALLBACK_MODEL || "gemini-flash-lite-latest";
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
  // Surface which quota was hit (per-minute vs per-day) so the admin log can tell them apart.
  const quota = text.match(/"quotaId":\s*"([^"]+)"/)?.[1];
  throw new Error(`Gemini ${r.status}${quota ? ` [${quota}]` : ""}: ${text.slice(0, 200)}`);
}

/**
 * Embeds texts in batches, pausing between batches to respect the per-minute quota.
 * Returns vectors for a prefix of `texts`: if the quota is still exhausted after retries,
 * it stops early and the caller leaves the remaining items for the next run.
 */
export async function embed(
  texts: string[],
  dim: number,
  stats: LlmStats,
  opts: { batch?: number; pauseMs?: number } = {},
): Promise<number[][]> {
  const out: number[][] = [];
  const model = EMBED_MODEL();
  const size = opts.batch ?? 90;
  for (let i = 0; i < texts.length; i += size) {
    if (i > 0) await new Promise((res) => setTimeout(res, opts.pauseMs ?? 65_000));
    const batch = texts.slice(i, i + size);
    stats.embedCalls++;
    let data: { embeddings: { values: number[] }[] };
    try {
      data = (await post(`models/${model}:batchEmbedContents`, {
        requests: batch.map((t) => ({
          model: `models/${model}`,
          content: { parts: [{ text: t }] },
          taskType: "CLUSTERING",
          outputDimensionality: dim,
        })),
      })) as { embeddings: { values: number[] }[] };
    } catch (e) {
      // Quota exhausted: return what we have (possibly nothing). Un-embedded items stay queued for the next run,
      // and the rest of the run (triage, summaries, enrichment) still proceeds.
      if (/Gemini 429/.test(String(e))) {
        const quota = String(e).match(/\[([A-Za-z]+)\]/)?.[1] ?? "quota";
        stats.errors.push(`embed stopped early at ${out.length}/${texts.length}: ${quota}`);
        break;
      }
      throw e;
    }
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
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: schema,
    },
  };
  type Resp = { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  let data: Resp;
  try {
    data = (await post(`models/${GEMINI_MODEL()}:generateContent`, body)) as Resp;
  } catch (e) {
    const fb = GEMINI_FALLBACK_MODEL();
    if (!/Gemini (404|503)/.test(String(e)) || fb === GEMINI_MODEL()) throw e;
    stats.calls++;
    data = (await post(`models/${fb}:generateContent`, body)) as Resp;
  }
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
