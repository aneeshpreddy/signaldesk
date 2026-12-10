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

async function post(path: string, body: unknown, attempt = 0, maxAttempts = 2): Promise<unknown> {
  const r = await fetch(`${BASE}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key() },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (r.ok) return r.json();
  const text = await r.text();
  if ((r.status === 429 || r.status >= 500) && attempt < maxAttempts) {
    // Honour the server's suggested retry delay when it gives one (capped).
    const m = text.match(/"retryDelay":\s*"(\d+)s"/);
    const wait = Math.min(m ? Number(m[1]) * 1000 : 4000 * (attempt + 1), 20000);
    await new Promise((res) => setTimeout(res, wait));
    return post(path, body, attempt + 1, maxAttempts);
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
        const quota = String(e).match(/\[([^\]]+)\]/)?.[1] ?? "quota";
        stats.errors.push(`embed stopped early at ${out.length}/${texts.length}: ${quota}`);
        break;
      }
      throw e;
    }
    for (const e of data.embeddings) out.push(normalize(e.values));
  }
  return out;
}

export interface GenerateOptions {
  model?: string;
  /** Tried when the primary model is unavailable (404/503) or, with fallbackOnQuota, rate-limited (429). */
  fallback?: string;
  fallbackOnQuota?: boolean;
  maxOutputTokens?: number;
  temperature?: number;
}

export async function generateJson<T>(
  system: string,
  prompt: string,
  schema: Record<string, unknown>,
  stats: LlmStats,
  opts: GenerateOptions = {},
): Promise<T & { _model?: string; _fallbackReason?: string }> {
  stats.calls++;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: opts.temperature ?? 0.2,
      responseMimeType: "application/json",
      responseSchema: schema,
      ...(opts.maxOutputTokens ? { maxOutputTokens: opts.maxOutputTokens } : {}),
    },
  };
  type Resp = { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
  const primary = opts.model ?? GEMINI_MODEL();
  const fb = opts.fallback ?? GEMINI_FALLBACK_MODEL();
  let used = primary;
  let fallbackReason: string | undefined;
  let data: Resp;
  try {
    // With a quota fallback available, don't sit through retry delays on 429.
    data = (await post(`models/${primary}:generateContent`, body, 0, opts.fallbackOnQuota ? 0 : 2)) as Resp;
  } catch (e) {
    const retryable = opts.fallbackOnQuota ? /Gemini (404|429|503)/ : /Gemini (404|503)/;
    if (!retryable.test(String(e)) || fb === primary) throw e;
    stats.calls++;
    used = fb;
    fallbackReason = String(e).slice(0, 120);
    data = (await post(`models/${fb}:generateContent`, body)) as Resp;
  }
  const cand = data.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try {
    const parsed = JSON.parse(text) as T & { _model?: string; _fallbackReason?: string };
    if (parsed && typeof parsed === "object") {
      parsed._model = used;
      if (fallbackReason) parsed._fallbackReason = fallbackReason;
    }
    return parsed;
  } catch {
    throw new Error(`Gemini returned non-JSON (${cand?.finishReason ?? "no candidate"}): ${text.slice(0, 160)}`);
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
