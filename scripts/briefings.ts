// Write or refresh editorial briefings outside the scheduled pipeline (backfill / testing).
//   npm run briefings                    -> next 20 due stories
//   npm run briefings -- --limit=40
//   npm run briefings -- --ids=114,305   -> these stories, regardless of due status
//   npm run briefings -- --ids=114 --as-of=2026-12-09T23:00:00Z   -> as if only reports up to then existed
//   npm run briefings -- --refresh       -> regenerate every current briefing (after prompt/validator changes)
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

async function main() {
  const { writeBriefings } = await import("../src/lib/briefing/generate");
  const { LlmStats } = await import("../src/lib/gemini");
  const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
  const stats = new LlmStats();
  const errors: string[] = [];
  const t0 = Date.now();
  let ids = arg("ids")?.split(",").map(Number);
  if (process.argv.includes("--refresh")) {
    const { db } = await import("../src/lib/db");
    const rows = (await db()`select id from clusters where briefing is not null and merged_into is null
      and last_item_at > now() - interval '36 hours' order by importance desc, source_count desc`) as { id: string }[];
    ids = rows.map((r) => Number(r.id));
  }
  const res = await writeBriefings(stats, errors, {
    limit: Number(arg("limit") ?? 20),
    deadline: Date.now() + 30 * 60_000,
    ids,
    asOf: arg("as-of") ? new Date(arg("as-of")!) : undefined,
  });
  console.log(JSON.stringify({ ...res, llmCalls: stats.calls, seconds: Math.round((Date.now() - t0) / 1000), errors }, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
