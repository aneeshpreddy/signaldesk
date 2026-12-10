// Clustering when embeddings are unavailable.
//
// The Gemini free tier allows 1,000 embedding requests per day, which is about one day of
// ingest volume. When that quota is gone the vector path cannot place new reports, and
// without this module they would wait in the queue (invisible to readers) until it resets.
//
// Fallback: shortlist candidate stories by weighted word overlap (TF-IDF over headlines and
// recent report titles), then let the text model, which has its own quota, decide per report:
// "same specific development as story N" or "new". New reports that describe the same
// event are grouped together. Stories created here have no centroid until
// `backfillCentroids` embeds their headline once the embedding quota returns, so the
// vector path and the consolidation pass can see them again.
import { PIPELINE, type Desk } from "../config";
import { db } from "../db";
import { embed, generateJson, type LlmStats } from "../gemini";
import { truncate } from "../text";
import { tokens } from "../tokens";

type Doc = { set: Set<string>; norm: number };

function makeIndex(texts: string[]) {
  const df = new Map<string, number>();
  const sets = texts.map((t) => new Set(tokens(t)));
  for (const s of sets) for (const w of s) df.set(w, (df.get(w) ?? 0) + 1);
  const N = sets.length;
  const idf = (w: string) => Math.log(1 + N / (df.get(w) ?? 1));
  const doc = (s: Set<string>): Doc => {
    let n = 0;
    for (const w of s) n += idf(w) ** 2;
    return { set: s, norm: Math.sqrt(n) || 1 };
  };
  const sim = (a: Doc, b: Doc) => {
    let dot = 0;
    const [small, big] = a.set.size < b.set.size ? [a.set, b.set] : [b.set, a.set];
    for (const w of small) if (big.has(w)) dot += idf(w) ** 2;
    return dot / (a.norm * b.norm);
  };
  return { sets, doc, sim };
}

type Candidate = { id: number; title: string; doc: Doc };

/**
 * Places queued reports that have no embedding. `force` = the daily embedding quota is gone,
 * so don't wait; otherwise only reports that have already waited a full run are handled here
 * (a per-minute 429 usually clears by the next run, and vectors cluster better).
 */
export async function clusterWithoutEmbeddings(
  stats: LlmStats,
  errors: string[],
  refresh: (ids: number[]) => Promise<void>,
  opts: { force: boolean; limit?: number; deadline: number; dryRun?: boolean },
): Promise<{ placed: number; created: number; joined: number; preview?: string[] }> {
  const sql = db();
  const out = { placed: 0, created: 0, joined: 0 };
  const queue = (await sql`
    select id, title, coalesce(snippet, '') as snippet, desk from items
    where cluster_id is null and embedding is null
      and published_at > now() - make_interval(hours => ${PIPELINE.maxItemAgeHours})
      and (${opts.force} or fetched_at < now() - interval '20 minutes')
    order by published_at desc limit ${opts.limit ?? 100}
  `) as { id: string; title: string; snippet: string; desk: Desk }[];
  if (!queue.length) return out;

  const active = (await sql`
    select c.id, coalesce(c.headline, '') as headline,
      (select string_agg(t.title, ' | ') from (select title from items where cluster_id = c.id order by published_at desc limit 6) t) as titles
    from clusters c
    where c.merged_into is null and c.last_item_at > now() - make_interval(hours => ${PIPELINE.clusterWindowHours})
  `) as { id: string; headline: string; titles: string | null }[];

  const texts = [
    ...active.map((c) => `${c.headline} ${c.titles ?? ""}`),
    ...queue.map((q) => `${q.title} ${truncate(q.snippet, 200)}`),
  ];
  const ix = makeIndex(texts);
  const candidates: Candidate[] = active.map((c, i) => ({
    id: Number(c.id),
    title: c.headline || (c.titles ?? "").split(" | ")[0] || "",
    doc: ix.doc(ix.sets[i]),
  }));
  const items = queue.map((q, k) => ({ id: Number(q.id), title: q.title, snippet: q.snippet, desk: q.desk, doc: ix.doc(ix.sets[active.length + k]) }));

  const assign = new Map<number, number>(); // item id -> cluster id
  const created: { id: number; desk: Desk }[] = [];
  const BATCH = 25;

  for (let b = 0; b < items.length; b += BATCH) {
    if (Date.now() > opts.deadline) break;
    const batch = items.slice(b, b + BATCH);
    // Shortlist up to 4 stories per report; stories created by earlier batches are candidates too.
    const shortlist = batch.map((it) =>
      candidates
        .map((c) => ({ c, s: ix.sim(it.doc, c.doc) }))
        .filter((x) => x.s >= 0.12)
        .sort((x, y) => y.s - x.s)
        .slice(0, 4)
        .map((x) => x.c),
    );
    const pool = [...new Map(shortlist.flat().map((c) => [c.id, c])).values()];

    let res: { items: { i: number; story: number; group: number }[] };
    try {
      res = await generateJson(
        "You assign incoming news reports to existing news stories. A report belongs to a story only if it reports the SAME " +
          "specific real-world event or development (same actors, same action, same moment). Related-but-different events, " +
          "follow-ups about a different action, and general background are NOT the same story. " +
          "For each report return story = the id of the matching story from its candidate list, or 0 if none matches. " +
          "For reports with story 0, give reports that describe the same new event the same group number (1, 2, 3...).",
        (pool.length
          ? "STORIES\n" + pool.map((c) => `S${c.id}: ${truncate(c.title, 160)}`).join("\n") + "\n\n"
          : "STORIES\n(none)\n\n") +
          "REPORTS\n" +
          batch
            .map(
              (it, j) =>
                `#${j}: ${truncate(it.title, 200)}${it.snippet ? ` — ${truncate(it.snippet, 140)}` : ""}\n   candidates: ${
                  shortlist[j].map((c) => `S${c.id}`).join(", ") || "none"
                }`,
            )
            .join("\n"),
        {
          type: "OBJECT",
          properties: {
            items: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: { i: { type: "INTEGER" }, story: { type: "INTEGER" }, group: { type: "INTEGER" } },
                required: ["i", "story", "group"],
              },
            },
          },
          required: ["items"],
        },
        stats,
      );
    } catch (e) {
      // Leave the batch queued; the next run tries again.
      errors.push(`[fallback] ${(e as Error).message.slice(0, 200)}`);
      continue;
    }

    const verdict = new Map(res.items.map((r) => [r.i, r]));
    const groups = new Map<number, typeof batch>();
    batch.forEach((it, j) => {
      const v = verdict.get(j);
      if (!v) return; // model skipped it: stays queued
      // Only accept a story that was actually on this report's shortlist.
      if (v.story && shortlist[j].some((c) => c.id === v.story)) {
        assign.set(it.id, v.story);
        out.joined++;
      } else {
        const g = v.group > 0 ? v.group : 1000 + j; // ungrouped -> its own story
        groups.set(g, [...(groups.get(g) ?? []), it]);
      }
    });

    if (groups.size) {
      const ids = (await sql`select nextval('clusters_id_seq') as id from generate_series(1, ${groups.size})`) as { id: string }[];
      [...groups.values()].forEach((members, k) => {
        const id = Number(ids[k].id);
        created.push({ id, desk: members[0].desk });
        for (const m of members) assign.set(m.id, id);
        // Later batches can join this new story.
        const set = new Set(members.flatMap((m) => [...m.doc.set]));
        candidates.push({ id, title: members[0].title, doc: ix.doc(set) });
      });
    }
  }

  if (!assign.size) return out;
  if (opts.dryRun) {
    const title = new Map([...candidates.map((c) => [c.id, c.title] as const)]);
    const isNew = new Set(created.map((c) => c.id));
    return {
      ...out,
      created: created.length,
      preview: items
        .filter((it) => assign.has(it.id))
        .map((it) => `${isNew.has(assign.get(it.id)!) ? "NEW " : "JOIN"} ${assign.get(it.id)} | ${truncate(it.title, 90)}  =>  ${truncate(title.get(assign.get(it.id)!) ?? "", 70)}`),
    };
  }
  if (created.length)
    await sql.query(
      `insert into clusters (id, desk) select r.id, r.desk from jsonb_to_recordset($1::jsonb) as r(id bigint, desk text)`,
      [JSON.stringify(created)],
    );
  const pairs = [...assign.entries()];
  await sql.query(
    `update items i set cluster_id = v.c from unnest($1::bigint[], $2::bigint[]) as v(id, c) where i.id = v.id and i.cluster_id is null`,
    [pairs.map((p) => p[0]), pairs.map((p) => p[1])],
  );
  await refresh([...new Set(pairs.map((p) => p[1]))]);
  out.placed = pairs.length;
  out.created = created.length;
  return out;
}

/**
 * Gives stories created by the fallback a centroid once embeddings work again: one embedding
 * of the story's headline (or first report) per story, instead of re-embedding every report.
 */
export async function backfillCentroids(stats: LlmStats, errors: string[], limit = 30): Promise<number> {
  const sql = db();
  const rows = (await sql`
    select c.id, coalesce(c.headline, (select title from items where cluster_id = c.id order by published_at limit 1)) as title,
      coalesce(c.summary, '') as summary
    from clusters c
    where c.centroid is null and c.merged_into is null and c.item_count > 0
      and c.last_item_at > now() - make_interval(hours => ${PIPELINE.clusterWindowHours})
    order by c.last_item_at desc limit ${limit}
  `) as { id: string; title: string | null; summary: string }[];
  const todo = rows.filter((r) => r.title);
  if (!todo.length) return 0;
  const vecs = await embed(todo.map((r) => truncate(`${r.title}. ${r.summary}`, 700)), PIPELINE.embedDim, stats, { batch: todo.length });
  for (const e of stats.errors.splice(0)) errors.push(`[centroids] ${e}`);
  if (!vecs.length) return 0;
  await sql.query(
    `update clusters c set centroid = array(select jsonb_array_elements_text(r.v)::real)
     from jsonb_to_recordset($1::jsonb) as r(id bigint, v jsonb) where c.id = r.id and c.centroid is null`,
    [JSON.stringify(todo.slice(0, vecs.length).map((r, k) => ({ id: Number(r.id), v: vecs[k].map((x) => Math.round(x * 1e4) / 1e4) })))],
  );
  return vecs.length;
}
