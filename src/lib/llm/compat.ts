// OpenAI-compatible chat completions (Groq, OpenRouter), used as fallbacks when every Gemini model is
// rate-limited or overloaded. Same contract as Gemini structured output: one JSON object back.

export type CompatProvider = "groq" | "openrouter";

const ENDPOINT: Record<CompatProvider, string> = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
};
const KEY_ENV: Record<CompatProvider, string> = { groq: "GROQ_API_KEY", openrouter: "OPENROUTER_API_KEY" };

export const compatKey = (p: CompatProvider) => process.env[KEY_ENV[p]] || "";

/** Gemini's OpenAPI-subset schema (types in capitals, `nullable`) → standard JSON Schema. */
export function toJsonSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(toJsonSchema);
  if (!s || typeof s !== "object") return s;
  const out: Record<string, unknown> = {};
  const src = s as Record<string, unknown>;
  for (const [k, v] of Object.entries(src)) {
    if (k === "nullable" || k === "propertyOrdering") continue;
    if (k === "type" && typeof v === "string") out.type = src.nullable ? [v.toLowerCase(), "null"] : v.toLowerCase();
    else if (k === "properties" && v && typeof v === "object")
      out.properties = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([p, ps]) => [p, toJsonSchema(ps)]));
    else out[k] = toJsonSchema(v);
  }
  return out;
}

/** Parses a model's JSON reply, tolerating code fences or a sentence around the object. */
export function parseJsonText(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error("no JSON object in reply");
  }
}

export class CompatError extends Error {
  constructor(
    message: string,
    public status: number,
    public daily = false,
  ) {
    super(message);
  }
}

export async function compatGenerate(
  provider: CompatProvider,
  model: string,
  system: string,
  prompt: string,
  schema: Record<string, unknown>,
  opts: { temperature?: number; maxOutputTokens?: number; timeoutMs?: number },
): Promise<unknown> {
  const key = compatKey(provider);
  if (!key) throw new CompatError(`${provider}: no API key`, 0);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), opts.timeoutMs ?? 60_000);
  try {
    const r = await fetch(ENDPOINT[provider], {
      method: "POST",
      signal: ac.signal,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(provider === "openrouter" ? { "X-Title": "SignalDesk", "HTTP-Referer": "https://signaldesk-beryl-seven.vercel.app" } : {}),
      },
      body: JSON.stringify({
        model,
        temperature: opts.temperature ?? 0.2,
        ...(opts.maxOutputTokens ? { max_tokens: opts.maxOutputTokens } : {}),
        response_format: { type: "json_object" },
        // Free reasoning models on OpenRouter otherwise spend the whole output budget thinking and return no answer.
        ...(provider === "openrouter" ? { reasoning: { effort: "low", exclude: true } } : {}),
        messages: [
          {
            role: "system",
            content:
              `${system}\n\nRespond with a single JSON object only (no prose, no code fences) that matches this JSON Schema:\n` +
              JSON.stringify(toJsonSchema(schema)),
          },
          { role: "user", content: prompt },
        ],
      }),
    });
    const text = await r.text();
    if (!r.ok) {
      // Daily caps are worded "per day" / "RPD" / "TPD" by both providers; anything else is short-lived.
      const daily = r.status === 429 && /per[ _-]?day|\bRPD\b|\bTPD\b|daily/i.test(text);
      throw new CompatError(`${provider} ${r.status}: ${text.replace(/\s+/g, " ").slice(0, 160)}`, r.status, daily);
    }
    const data = JSON.parse(text) as { choices?: { message?: { content?: string }; finish_reason?: string }[]; error?: { message?: string } };
    if (data.error) throw new CompatError(`${provider}: ${data.error.message ?? "error"}`, 502);
    const choice = data.choices?.[0];
    const content = choice?.message?.content ?? "";
    try {
      return parseJsonText(content);
    } catch {
      // A bad answer, not an outage: status 422 means "try the next model" without a cooldown.
      const why = choice?.finish_reason === "length" ? "ran out of output tokens" : `finish=${choice?.finish_reason ?? "?"}`;
      throw new CompatError(`${provider} returned no JSON (${why}): ${content.slice(0, 120)}`, 422);
    }
  } catch (e) {
    if (e instanceof CompatError) throw e;
    throw new CompatError(`${provider}: ${(e as Error).name === "AbortError" ? "timed out" : (e as Error).message}`, 0);
  } finally {
    clearTimeout(timer);
  }
}
