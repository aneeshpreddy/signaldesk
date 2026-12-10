import { PIPELINE } from "../config";
import { db } from "../db";
import { cosine, generateJson, normalize, type LlmStats } from "../gemini";
import { jaccard, tokens } from "../tokens";

// Story consolidation. Clustering assigns each new report to the nearest story at the time it
// arrives, so two stories about one event can be born in different runs before either centroid
// settles (e.g. five separate "Nvidia cuts Huang's pay to $1" stories). Each run:
//   1. finds pairs of active stories whose centroids are very close or, when either story has no
//      embedding (created while the embedding quota was exhausted), whose headlines share most words,
//   2. asks the LLM whether each pair is the same development (headline + summary),
//   3. merges confirmed pairs into the larger story (union-find, so chains collapse),
//      marks the absorbed story merged_into=<root> (old links redirect) and re-queues the
//      root for a fresh summary over all of its reports.
// Pairs already judged are remembered in cluster_pair_checks.

/** Headline word overlap that makes a pair worth asking about when embeddings are missing. */
export const LEXICAL_MIN = 0.35;

const round = (v: number[]) => v.map((x) => Math.round(x * 1e4) / 1e4);

export async function consolidate(
  stats: LlmStats,
  errors: string[],
  refresh: (ids: number[]) => Promise<void>,
  opts: { maxPairs?: number } = {},
): Promise<{ checked: number; merged: number }> {
  const sql = db();
  const rows = (await sql`
    select c.id, c.centroid, c.item_count, c.desk,
      coalesce(c.headline, (select title from items where cluster_id = c.id order by published_at limit 1)) as headline,
      coalesce(c.summary, '') as summary
    from clusters c
    where c.relevant and c.triaged and c.merged_into is null
      and c.last_item_at > now() - make_interval(hours => ${PIPELINE.clusterWindowHours})`) as {
    id: string; centroid: number[] | null; item_count: number; desk: string; headline: string; summary: string;
  }[];
  if (rows.length < 2) return { checked: 0, merged: 0 };

  const C = rows.map((r) => r.centroid?.map(Number) ?? null);
  const T = rows.map((r) => new Set(tokens(r.headline ?? "")));
  // Embedding pairs rank first (sim 0.92–1); lexical pairs follow, ranked by word overlap.
  const cands: { i: number; j: number; sim: number }[] = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const ci = C[i], cj = C[j];
      if (ci && cj) {
        const sim = cosine(ci, cj);
        if (sim >= PIPELINE.consolidateMin) cands.push({ i, j, sim });
      } else {
        const lex = jaccard(T[i], T[j]);
        if (lex >= LEXICAL_MIN) cands.push({ i, j, sim: lex - 1 });
      }
    }
  if (!cands.length) return { checked: 0, merged: 0 };

  const key = (a: number, b: number) => (a < b ? [a, b] : [b, a]);
  const done = (await sql`select a, b from cluster_pair_checks`) as { a: string; b: string }[];
  const seen = new Set(done.map((d) => `${d.a}:${d.b}`));
  const todo = cands
    .filter((c) => {
      const [a, b] = key(Number(rows[c.i].id), Number(rows[c.j].id));
      return !seen.has(`${a}:${b}`);
    })
    .sort((x, y) => y.sim - x.sim)
    .slice(0, opts.maxPairs ?? 60);
  if (!todo.length) return { checked: 0, merged: 0 };

  let verdicts: Record<number, boolean> = {};
  try {
    const res = await generateJson<{ pairs: { i: number; same: boolean }[] }>(
      "You consolidate a news site's story list. For each numbered pair of stories, answer same=true only if both " +
        "describe the SAME specific development — the same announcement, filing, decision, attack, vote or data release — " +
        "even if worded or angled differently. Reactions, analysis pieces, follow-up events, or different developments " +
        "about the same company or country are NOT the same.",
      todo
        .map((c, n) => `#${n}\nA: ${rows[c.i].headline} — ${rows[c.i].summary.slice(0, 260)}\nB: ${rows[c.j].headline} — ${rows[c.j].summary.slice(0, 260)}`)
        .join("\n\n"),
      {
        type: "OBJECT",
        properties: { pairs: { type: "ARRAY", items: { type: "OBJECT", properties: { i: { type: "INTEGER" }, same: { type: "BOOLEAN" } }, required: ["i", "same"] } } },
        required: ["pairs"],
      },
      stats,
    );
    verdicts = Object.fromEntries(res.pairs.map((p) => [p.i, p.same]));
  } catch (e) {
    errors.push(`[consolidate] ${(e as Error).message}`);
    return { checked: 0, merged: 0 };
  }

  // Remember every judged pair (model may skip some: those are retried next run).
  const judged = todo
    .map((c, n) => ({ c, n }))
    .filter(({ n }) => n in verdicts)
    .map(({ c, n }) => {
      const [a, b] = key(Number(rows[c.i].id), Number(rows[c.j].id));
      return { a, b, same: verdicts[n] === true };
    });
  if (judged.length)
    await sql.query(
      `insert into cluster_pair_checks (a, b, same) select a, b, same from jsonb_to_recordset($1::jsonb) as r(a bigint, b bigint, same boolean)
       on conflict (a, b) do nothing`,
      [JSON.stringify(judged)],
    );

  // Union-find over confirmed pairs; root = the story with most reports.
  const parent = rows.map((_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (const [n, c] of todo.entries()) {
    if (!verdicts[n]) continue;
    const a = find(c.i);
    const b = find(c.j);
    if (a === b) continue;
    const [keep, drop] = rows[a].item_count >= rows[b].item_count ? [a, b] : [b, a];
    parent[drop] = keep;
  }
  const groups = new Map<number, number[]>();
  rows.forEach((_, i) => {
    const r = find(i);
    if (r !== i) groups.set(r, [...(groups.get(r) ?? []), i]);
  });
  if (!groups.size) return { checked: judged.length, merged: 0 };

  let merged = 0;
  for (const [root, members] of groups) {
    const rootId = Number(rows[root].id);
    const dropIds = members.map((m) => Number(rows[m].id));
    // Weighted centroid of the merged story, over the members that have one.
    const all = [root, ...members].filter((k) => C[k]);
    const total = all.reduce((n, k) => n + rows[k].item_count, 0) || 1;
    const centroid = all.length ? normalize(C[all[0]]!.map((_, d) => all.reduce((s, k) => s + C[k]![d] * rows[k].item_count, 0) / total)) : null;
    await sql`update items set cluster_id = ${rootId} where cluster_id = any(${dropIds}::bigint[])`;
    await sql.query(
      `update clusters set merged_into = $1, relevant = false, needs_summary = false where id = any($2::bigint[])`,
      [rootId, dropIds],
    );
    // Earlier merges that pointed at a now-absorbed story follow it to the new root.
    await sql.query(`update clusters set merged_into = $1 where merged_into = any($2::bigint[])`, [rootId, dropIds]);
    if (centroid)
      await sql.query(
        `update clusters set centroid = array(select jsonb_array_elements_text($2::jsonb)::real), needs_summary = true where id = $1`,
        [rootId, JSON.stringify(round(centroid))],
      );
    else await sql`update clusters set needs_summary = true where id = ${rootId}`;
    await refresh([rootId]);
    merged += dropIds.length;
  }
  return { checked: judged.length, merged };
}
