import { db } from "../db";
import { generateJson, type LlmStats } from "../gemini";

// Post-summary enrichment, best-effort and bounded so a run stays inside its time budget:
// topic tags for stories summarised before topics existed (backfill).
// Story images are handled by src/lib/images/resolve.ts (pipeline step 9b).

export function normalizeTopics(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of raw) {
    if (typeof t !== "string") continue;
    const v = t.replace(/\s+/g, " ").replace(/^#/, "").trim().slice(0, 32);
    if (v.length < 2 || /^(news|economy|politics|world|business|technology|markets?)$/i.test(v)) continue;
    const k = v.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out.slice(0, 3);
}

export const TOPIC_RULES =
  "topics: 1-3 tags naming the specific countries, regions, organisations, companies, people or well-known " +
  "themes the story is about, using short canonical common names in Title Case (e.g. \"Iran\", \"Iraq\", \"Israel\", " +
  "\"India\", \"China\", \"Strait of Hormuz\", \"Federal Reserve\", \"OPEC\", \"Oil\", \"Sanctions\", \"Nvidia\", \"OpenAI\", " +
  "\"Semiconductors\"). Prefer names that other stories would share. No generic words like \"Economy\" or \"News\".";

/** Backfill topic tags for summarised stories that have none yet (headline-only, cheap). */
export async function tagTopics(stats: LlmStats, errors: string[], maxCalls = 2): Promise<number> {
  const sql = db();
  let done = 0;
  for (let call = 0; call < maxCalls; call++) {
    const rows = (await sql`
      select id, headline, coalesce(summary, '') as summary from clusters
      where relevant and summarized_at is not null and not topics_tagged
        and last_item_at > now() - interval '48 hours'
      order by importance desc, source_count desc limit 50`) as { id: string; headline: string; summary: string }[];
    if (!rows.length) break;
    try {
      const res = await generateJson<{ results: { id: number; topics: string[] }[] }>(
        `You tag news stories for topic navigation. For each story return ${TOPIC_RULES}`,
        rows.map((r) => `id=${r.id} ${r.headline} — ${r.summary.slice(0, 220)}`).join("\n"),
        {
          type: "OBJECT",
          properties: {
            results: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: { id: { type: "INTEGER" }, topics: { type: "ARRAY", items: { type: "STRING" } } },
                required: ["id", "topics"],
              },
            },
          },
          required: ["results"],
        },
        stats,
      );
      const valid = new Set(rows.map((r) => Number(r.id)));
      const updates = res.results
        .filter((r) => valid.has(Number(r.id)))
        .map((r) => ({ id: Number(r.id), topics: normalizeTopics(r.topics) }));
      // Mark the whole batch as tagged even if the model skipped one, so it is not retried forever.
      const byId = new Map(updates.map((u) => [u.id, u.topics]));
      const all = rows.map((r) => ({ id: Number(r.id), topics: byId.get(Number(r.id)) ?? [] }));
      await sql.query(
        `update clusters c set topics = r.topics, topics_tagged = true
         from jsonb_to_recordset($1::jsonb) as r(id bigint, topics jsonb) where c.id = r.id`,
        [JSON.stringify(all)],
      );
      done += updates.length;
    } catch (e) {
      errors.push(`[topics] ${(e as Error).message}`);
      break;
    }
  }
  return done;
}
