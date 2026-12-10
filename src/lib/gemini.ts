// Minimal Gemini REST client (no SDK): embeddings + JSON-schema structured generation.
// generateJson walks a chain of models: the requested Gemini model, its fallback, further Gemini models
// (each has its own free daily quota), then Groq and OpenRouter when their keys are set.
import { CompatError, compatGenerate, compatKey, type CompatProvider } from "./llm/compat";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

// Checked 2026-12-10: gemini-2.5-* is closed to new keys; 3.5-flash-lite works with JSON schema.
export const GEMINI_MODEL = () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
// Used when the primary model is overloaded (503) or unavailable (404).
export const GEMINI_FALLBACK_MODEL = () => process.env.GEMINI_FALLBACK_MODEL || "gemini-flash-lite-latest";
export const EMBED_MODEL = () => process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
// Further Gemini models tried after the primary and fallback (checked 2026-12-10: both accept JSON schema).
const GEMINI_EXTRA = () => list(process.env.GEMINI_EXTRA_MODELS, "gemini-flash-latest,gemini-3.1-flash-lite");
// Checked 2026-12-11 with full briefing dry runs (npm run llm:check lists what each account offers).
const GROQ_MODELS = () => list(process.env.GROQ_MODELS, "qwen/qwen3.8-27b,openai/gpt-oss-120b,openai/gpt-oss-20b");
const OPENROUTER_MODELS = () => list(process.env.OPENROUTER_MODELS, "meta/muse-ember-1.1:free,google/gemma-4-31b-it:free");

function list(v: string | undefined, dflt: string) {
  return (v ?? dflt).split(",").map((x) => x.trim()).filter(Boolean);
}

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

async function post(path: string, body: unknown, attempt = 0, maxAttempts = 2, timeoutMs = 90_000): Promise<unknown> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  let r: Response;
  try {
    r = await fetch(`${BASE}/${path}`, {
      method: "POST",
      signal: ac.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": key() },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch (e) {
    throw new Error(`Gemini 504: ${(e as Error).name === "AbortError" ? "timed out" : (e as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
  if (r.ok) return r.json();
  const text = await r.text();
  if ((r.status === 429 || r.status >= 500) && attempt < maxAttempts) {
    // Honour the server's suggested retry delay when it gives one (capped).
    const m = text.match(/"retryDelay":\s*"(\d+)s"/);
    const wait = Math.min(m ? Number(m[1]) * 1000 : 4000 * (attempt + 1), 20000);
    await new Promise((res) => setTimeout(res, wait));
    return post(path, body, attempt + 1, maxAttempts, timeoutMs);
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
  /** Second Gemini model in the chain (default GEMINI_FALLBACK_MODEL). */
  fallback?: string;
  /** Kept for callers; every model in the chain is now tried on rate limits. */
  fallbackOnQuota?: boolean;
  maxOutputTokens?: number;
  temperature?: number;
}

export type Candidate = { provider: "gemini" | CompatProvider; model: string };
const label = (c: Candidate) => (c.provider === "gemini" ? c.model : `${c.provider}:${c.model}`);

// Models that recently failed with a rate limit or overload are skipped until this time (per warm instance).
const coolUntil = new Map<string, number>();

/** Next midnight Pacific time, when Gemini's free daily quotas reset. */
export function nextPacificMidnight(now = new Date()): number {
  const pt = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  const offset = now.getTime() - pt.getTime();
  const midnight = new Date(pt);
  midnight.setHours(24, 0, 0, 0);
  return midnight.getTime() + offset;
}

/** How long to skip a model after an error, or 0 to keep it available. */
export function cooldownMs(c: Candidate, msg: string, status: number, daily: boolean, now = Date.now()): number {
  if (c.provider === "gemini") {
    if (/Gemini 429/.test(msg) && /PerDay/i.test(msg)) return nextPacificMidnight(new Date(now)) - now;
    if (/Gemini 429/.test(msg)) return 60_000;
    if (/Gemini (5\d\d)/.test(msg)) return 3 * 60_000;
    if (/Gemini 404/.test(msg)) return 6 * 3600_000;
    return 0;
  }
  if (status === 429) return daily ? 3600_000 : 60_000;
  if (status === 401 || status === 403 || status === 404) return 6 * 3600_000;
  if (status >= 500 || status === 0) return 3 * 60_000;
  return 0;
}

export function modelChain(opts: GenerateOptions = {}): Candidate[] {
  const gem = [opts.model ?? GEMINI_MODEL(), opts.fallback ?? GEMINI_FALLBACK_MODEL(), ...GEMINI_EXTRA()];
  const out: Candidate[] = [...new Set(gem)].map((model) => ({ provider: "gemini", model }));
  for (const p of ["groq", "openrouter"] as const) {
    if (!compatKey(p)) continue;
    for (const model of p === "groq" ? GROQ_MODELS() : OPENROUTER_MODELS()) out.push({ provider: p, model });
  }
  return out;
}

async function geminiGenerate(model: string, body: unknown, maxAttempts: number, timeoutMs: number): Promise<unknown> {
  type Resp = { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
  const data = (await post(`models/${model}:generateContent`, body, 0, maxAttempts, timeoutMs)) as Resp;
  const cand = data.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Gemini returned non-JSON (${cand?.finishReason ?? "no candidate"}): ${text.slice(0, 160)}`);
  }
}

function geminiBody(system: string, prompt: string, schema: Record<string, unknown>, opts: GenerateOptions) {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: opts.temperature ?? 0.2,
      responseMimeType: "application/json",
      responseSchema: schema,
      ...(opts.maxOutputTokens ? { maxOutputTokens: opts.maxOutputTokens } : {}),
    },
  };
}

/** One structured-JSON request to one model (no chain, no cooldowns). */
export async function callModel(
  c: Candidate,
  system: string,
  prompt: string,
  schema: Record<string, unknown>,
  opts: GenerateOptions & { maxAttempts?: number; timeoutMs?: number } = {},
): Promise<unknown> {
  const timeoutMs = opts.timeoutMs ?? 90_000;
  return c.provider === "gemini"
    ? geminiGenerate(c.model, geminiBody(system, prompt, schema, opts), opts.maxAttempts ?? 0, timeoutMs)
    : compatGenerate(c.provider, c.model, system, prompt, schema, { ...opts, timeoutMs });
}

export async function generateJson<T>(
  system: string,
  prompt: string,
  schema: Record<string, unknown>,
  stats: LlmStats,
  opts: GenerateOptions = {},
): Promise<T & { _model?: string; _fallbackReason?: string }> {
  const required = Array.isArray(schema.required) ? (schema.required as string[]) : [];
  const chain = modelChain(opts);
  const live = chain.filter((c) => (coolUntil.get(label(c)) ?? 0) <= Date.now());
  if (!live.length) {
    stats.calls++;
    throw new Error(`LLM unavailable: all ${chain.length} models are rate-limited or overloaded (Gemini 429)`);
  }
  const failures: string[] = [];
  for (const [n, c] of live.entries()) {
    const last = n === live.length - 1;
    stats.calls++;
    try {
      const raw = await callModel(c, system, prompt, schema, { ...opts, maxAttempts: last ? 1 : 0, timeoutMs: last ? 90_000 : 45_000 });
      if (!raw || typeof raw !== "object" || required.some((k) => !(k in (raw as object)))) {
        throw new Error(`${label(c)} returned JSON without ${required.join(", ")}`);
      }
      const parsed = raw as T & { _model?: string; _fallbackReason?: string };
      parsed._model = label(c);
      if (failures.length) parsed._fallbackReason = failures[0].slice(0, 120);
      return parsed;
    } catch (e) {
      const msg = (e as Error).message;
      const status = e instanceof CompatError ? e.status : 0;
      const daily = e instanceof CompatError ? e.daily : false;
      const ms = cooldownMs(c, msg, status, daily);
      if (ms > 0) coolUntil.set(label(c), Date.now() + ms);
      failures.push(`${label(c)}: ${msg.slice(0, 140)}`);
    }
  }
  // Keep "Gemini 429" in the message when quotas were the cause, so callers can stop for this run.
  throw new Error(`LLM unavailable (${failures.length} models failed): ${failures.join(" | ").slice(0, 900)}`);
}

/** Test hook: forget rate-limit cooldowns. */
export function __resetLlmCooldowns() {
  coolUntil.clear();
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
