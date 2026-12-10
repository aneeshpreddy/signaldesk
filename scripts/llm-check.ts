// Checks every model in the LLM chain with one tiny structured-JSON request, and lists the models each
// configured provider offers (to pick GROQ_MODELS / OPENROUTER_MODELS). Never prints API keys.
//   npm run llm:check
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

const SCHEMA = { type: "OBJECT", properties: { summary: { type: "STRING" } }, required: ["summary"] };
const PROMPT = "In one sentence: Brent crude rose 6% after reports of tanker attacks near the Strait of Hormuz.";

async function listModels(provider: "groq" | "openrouter", key: string) {
  const url = provider === "groq" ? "https://api.groq.com/openai/v1/models" : "https://openrouter.ai/api/v1/models";
  const r = await fetch(url, { headers: { Authorization: `Bearer ${key}` } });
  if (!r.ok) return `HTTP ${r.status}`;
  const ids = ((await r.json()) as { data: { id: string }[] }).data.map((m) => m.id);
  const pick = provider === "openrouter" ? ids.filter((id) => id.endsWith(":free")) : ids.filter((id) => !/whisper|tts|guard|embed/i.test(id));
  return `${pick.length} ${provider === "openrouter" ? "free " : ""}models: ${pick.slice(0, 40).join(", ")}`;
}

(async () => {
  const { compatKey } = await import("../src/lib/llm/compat");
  const { callModel, modelChain } = await import("../src/lib/gemini");
  for (const p of ["groq", "openrouter"] as const) {
    const key = compatKey(p);
    console.log(`${p}: ${key ? "key set" : "no key"}`);
    if (key) console.log(`  ${await listModels(p, key)}`);
  }
  const chain = modelChain();
  console.log(`\nchain (${chain.length}): ${chain.map((c) => (c.provider === "gemini" ? c.model : `${c.provider}:${c.model}`)).join(" → ")}\n`);
  for (const c of chain) {
    const label = c.provider === "gemini" ? c.model : `${c.provider}:${c.model}`;
    const t0 = Date.now();
    try {
      const r = (await callModel(c, "You summarise news.", PROMPT, SCHEMA, { timeoutMs: 45_000 })) as { summary?: string };
      if (!r?.summary) throw new Error("reply without summary");
      console.log(`OK    ${label.padEnd(44)} ${Date.now() - t0} ms  ${r.summary.slice(0, 70)}`);
    } catch (e) {
      console.log(`FAIL  ${label.padEnd(44)} ${Date.now() - t0} ms  ${(e as Error).message.replace(/\s+/g, " ").slice(0, 110)}`);
    }
  }
})();
