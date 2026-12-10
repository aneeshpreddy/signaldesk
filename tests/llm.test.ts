import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { __resetLlmCooldowns, cooldownMs, generateJson, LlmStats, modelChain, nextPacificMidnight } from "../src/lib/gemini";
import { parseJsonText, toJsonSchema } from "../src/lib/llm/compat";

const SCHEMA = { type: "OBJECT", properties: { ok: { type: "BOOLEAN" }, note: { type: "STRING", nullable: true } }, required: ["ok"] };
const realFetch = globalThis.fetch;

type Reply = { status: number; body: unknown };
/** Replaces fetch with a router keyed by a substring of the URL (or of the body, for Groq/OpenRouter model ids). */
function fakeFetch(routes: [string, Reply | (() => Reply)][], seen: string[] = []) {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? init.body : "";
    const model = (body.match(/"model":"([^"]+)"/) ?? [])[1];
    const tag = url.includes("generativelanguage") ? url.split("/models/")[1].split(":")[0] : `${url.includes("groq") ? "groq" : "openrouter"}:${model}`;
    seen.push(tag);
    const hit = routes.find(([k]) => tag === k);
    const r = hit ? (typeof hit[1] === "function" ? hit[1]() : hit[1]) : { status: 404, body: { error: { message: "no route" } } };
    return new Response(typeof r.body === "string" ? r.body : JSON.stringify(r.body), { status: r.status });
  }) as typeof fetch;
  return seen;
}
const gemOk = (obj: unknown): Reply => ({ status: 200, body: { candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] } });
const gemDaily: Reply = { status: 429, body: '{"error":{"code":429,"details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}' };
const gemBusy: Reply = { status: 503, body: '{"error":{"code":503,"message":"high demand"}}' };
const compatOk = (content: string): Reply => ({ status: 200, body: { choices: [{ message: { content }, finish_reason: "stop" }] } });

beforeEach(() => {
  globalThis.fetch = realFetch;
  __resetLlmCooldowns();
  process.env.GEMINI_API_KEY = "test";
  process.env.GEMINI_MODEL = "g-primary";
  process.env.GEMINI_FALLBACK_MODEL = "g-fallback";
  process.env.GEMINI_EXTRA_MODELS = "g-extra";
  process.env.GROQ_MODELS = "llama-big";
  process.env.OPENROUTER_MODELS = "free-model";
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
});

test("chain: Gemini models first, then Groq and OpenRouter only when their keys are set", () => {
  assert.deepEqual(modelChain().map((c) => c.model), ["g-primary", "g-fallback", "g-extra"]);
  process.env.GROQ_API_KEY = "k";
  process.env.OPENROUTER_API_KEY = "k";
  assert.deepEqual(modelChain({ model: "g-story" }).map((c) => `${c.provider}:${c.model}`), [
    "gemini:g-story", "gemini:g-fallback", "gemini:g-extra", "groq:llama-big", "openrouter:free-model",
  ]);
});

test("daily quota and overload move down the chain; result names the model used", async () => {
  const seen = fakeFetch([["g-primary", gemDaily], ["g-fallback", gemBusy], ["g-extra", gemOk({ ok: true })]]);
  const r = await generateJson<{ ok: boolean }>("sys", "prompt", SCHEMA, new LlmStats());
  assert.equal(r.ok, true);
  assert.equal(r._model, "g-extra");
  assert.match(r._fallbackReason ?? "", /g-primary/);
  assert.deepEqual(seen, ["g-primary", "g-fallback", "g-extra"]);
});

test("falls through to Groq with a JSON-schema prompt when every Gemini model fails", async () => {
  process.env.GROQ_API_KEY = "k";
  let sent = "";
  globalThis.fetch = realFetch;
  const seen = fakeFetch([["g-primary", gemDaily], ["g-fallback", gemDaily], ["g-extra", gemDaily], ["groq:llama-big", compatOk('```json\n{"ok": true}\n```')]]);
  const inner = globalThis.fetch;
  globalThis.fetch = (async (i: string | URL | Request, init?: RequestInit) => {
    if (String(i).includes("groq")) sent = String(init?.body);
    return inner(i, init);
  }) as typeof fetch;
  const r = await generateJson<{ ok: boolean }>("sys", "prompt", SCHEMA, new LlmStats());
  assert.equal(r._model, "groq:llama-big");
  assert.equal(r.ok, true);
  assert.match(sent, /json_object/);
  assert.match(sent, /\\"type\\":\\"boolean\\"/); // schema converted to standard JSON Schema
  assert.deepEqual(seen.slice(-1), ["groq:llama-big"]);
});

test("a reply missing required fields is rejected and the next model is tried", async () => {
  fakeFetch([["g-primary", gemOk({ wrong: 1 })], ["g-fallback", gemOk({ ok: false })]]);
  const r = await generateJson<{ ok: boolean }>("sys", "prompt", SCHEMA, new LlmStats());
  assert.equal(r._model, "g-fallback");
  assert.equal(r.ok, false);
});

test("models on a daily cooldown are skipped on the next call; all failing gives LLM unavailable", async () => {
  const seen = fakeFetch([["g-primary", gemDaily], ["g-fallback", gemDaily], ["g-extra", gemDaily]]);
  await assert.rejects(generateJson("s", "p", SCHEMA, new LlmStats()), /LLM unavailable \(3 models failed\).*Gemini 429/);
  seen.length = 0;
  await assert.rejects(generateJson("s", "p", SCHEMA, new LlmStats()), /LLM unavailable: all 3 models/);
  assert.equal(seen.length, 0, "no requests while every model is cooling down");
});

test("cooldowns: Gemini daily quota lasts until Pacific midnight, per-minute 60 s", () => {
  const now = Date.parse("2026-12-10T18:00:00Z"); // 10:00 PST
  const g = { provider: "gemini" as const, model: "m" };
  assert.equal(nextPacificMidnight(new Date(now)), Date.parse("2026-12-11T08:00:00Z"));
  assert.equal(cooldownMs(g, "Gemini 429 [GenerateRequestsPerDayPerProjectPerModel-FreeTier]", 0, false, now), 14 * 3600_000);
  assert.equal(cooldownMs(g, "Gemini 429 [GenerateRequestsPerMinute]", 0, false, now), 60_000);
  assert.equal(cooldownMs(g, "Gemini returned non-JSON", 0, false, now), 0);
  assert.equal(cooldownMs({ provider: "groq", model: "x" }, "groq 429", 429, true, now), 3600_000);
});

test("schema conversion and tolerant JSON parsing", () => {
  assert.deepEqual(toJsonSchema(SCHEMA), {
    type: "object", properties: { ok: { type: "boolean" }, note: { type: ["string", "null"] } }, required: ["ok"],
  });
  assert.deepEqual(parseJsonText('Here you go: {"a": 1} hope that helps'), { a: 1 });
  assert.throws(() => parseJsonText("no json here"));
});

test.after(() => {
  globalThis.fetch = realFetch;
});

test("an empty or truncated Groq/OpenRouter reply moves on without a cooldown", async () => {
  process.env.GROQ_API_KEY = "k";
  process.env.GROQ_MODELS = "think,answer";
  const truncated: Reply = { status: 200, body: { choices: [{ message: { content: "" }, finish_reason: "length" }] } };
  const gem = [["g-primary", gemDaily], ["g-fallback", gemDaily], ["g-extra", gemDaily]] as [string, Reply][];
  const seen = fakeFetch([...gem, ["groq:think", truncated], ["groq:answer", compatOk('{"ok": true}')]]);
  const r = await generateJson<{ ok: boolean }>("s", "p", SCHEMA, new LlmStats());
  assert.equal(r._model, "groq:answer");
  assert.match(r._fallbackReason ?? "", /g-primary/);
  seen.length = 0;
  await generateJson("s", "p", SCHEMA, new LlmStats());
  assert.deepEqual(seen, ["groq:think", "groq:answer"], "the truncating model is tried again; daily-limited Gemini models are not");
});
