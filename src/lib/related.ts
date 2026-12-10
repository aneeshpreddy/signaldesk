// RELATED COVERAGE: connects a story to developments in other parts of the taxonomy.
//
// Two kinds, never mixed:
//  - "connected": stories that share specific entities with this one (topic tags such as
//    "Strait of Hormuz", or countries named in the headline/tags). Shared entities are weighted by
//    rarity (IDF over the last 72h), so a generic tag alone ("United States") never qualifies.
//    Story-embedding similarity, when both stories have one, nudges the ranking.
//  - "implication": the curated area-to-area relationships in taxonomy.ts IMPLICATIONS (e.g.
//    Middle East → oil markets). Shown as *possible* implications with the general reason;
//    they do not claim the two stories report on each other.

import { countryByCode } from "./countries";
import { db } from "./db";
import { getFeed, type Story, type StoryTaxonomy } from "./queries";
import { TRENDING_STOPLIST } from "./sections";
import { ancestry, IMPLICATIONS, nodeById, nodeShort } from "./taxonomy";

export interface RelatedItem {
  story: Story;
  kind: "connected" | "implication";
  reason: string;
  /** Where the related story sits, e.g. "Markets › Oil & commodities". */
  where: string;
  whereHref: string | null;
}

const WINDOW_H = 72;
const MIN_SCORE = 2.6;
/** A single shared entity only counts if it is this rare (IDF), i.e. not a broad tag like "China". */
const MIN_SINGLE = 3.3;
const MAX_CONNECTED = 6;
const MAX_PER_DESK = 2;
const MAX_IMPLICATIONS = 3;

function placeOf(nodeId: string | null): { where: string; whereHref: string | null } {
  if (!nodeId || !nodeById(nodeId)) return { where: "", whereHref: null };
  const chain = ancestry(nodeId);
  const shown = chain.length > 2 ? [chain[0], chain[chain.length - 1]] : chain;
  return { where: shown.map(nodeShort).join(" › "), whereHref: `/${nodeId}` };
}

function cosine(a: number[], b: number[]) {
  let d = 0;
  for (let i = 0; i < a.length && i < b.length; i++) d += a[i] * b[i];
  return d; // centroids are unit-normalised
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export async function getRelatedCoverage(story: Story, tax: StoryTaxonomy): Promise<RelatedItem[]> {
  const sql = db();
  const topics = story.topics.filter((t) => !TRENDING_STOPLIST.has(t.toLowerCase()));
  const topicsLower = topics.map((t) => t.toLowerCase());
  const countries = tax.countries.filter((c) => c.score >= 2).map((c) => c.country);

  // ---- connected: candidates sharing a topic tag or a named country
  type Cand = { id: string; primary_node: string | null; topics: string[]; countries: string[] | null };
  const [cands, df] = await Promise.all([
    topicsLower.length || countries.length
      ? (sql.query(
          `select c.id, c.primary_node, c.topics,
             (select array_agg(country) from story_countries x where x.cluster_id = c.id and x.score >= 2) as countries
           from clusters c
           where c.relevant and c.triaged and c.merged_into is null and c.id <> $1
             and c.last_item_at > now() - make_interval(hours => $4)
             and (exists (select 1 from jsonb_array_elements_text(c.topics) t where lower(t) = any($2::text[]))
               or exists (select 1 from story_countries x where x.cluster_id = c.id and x.score >= 2 and x.country = any($3::text[])))
           order by c.last_item_at desc limit 250`,
          [story.id, topicsLower, countries, WINDOW_H],
        ) as unknown as Promise<Cand[]>)
      : Promise.resolve([] as Cand[]),
    sql.query(
      `select (select count(*)::int from clusters where relevant and merged_into is null
                 and last_item_at > now() - make_interval(hours => $3)) as n,
         coalesce((select json_object_agg(t, n) from (
           select lower(tag) t, count(*)::int n from clusters c, jsonb_array_elements_text(c.topics) tag
           where c.relevant and c.last_item_at > now() - make_interval(hours => $3) and lower(tag) = any($1::text[])
           group by 1) s), '{}') as topics,
         coalesce((select json_object_agg(country, n) from (
           select x.country, count(*)::int n from story_countries x join clusters c on c.id = x.cluster_id
           where x.score >= 2 and c.relevant and c.last_item_at > now() - make_interval(hours => $3) and x.country = any($2::text[])
           group by 1) s), '{}') as countries`,
      [topicsLower, countries, WINDOW_H],
    ) as unknown as Promise<{ n: number; topics: Record<string, number>; countries: Record<string, number> }[]>,
  ]);
  const N = Math.max(df[0]?.n ?? 1, 1);
  const idf = (n: number | undefined) => Math.log(1 + N / Math.max(n ?? 1, 1));
  const topicName = new Map(topics.map((t) => [t.toLowerCase(), t]));

  const scored = cands
    .map((c) => {
      const sharedT = [...new Set(c.topics.map((t) => t.toLowerCase()))].filter((t) => topicName.has(t));
      const sharedC = (c.countries ?? []).filter((x) => countries.includes(x));
      // A country also present as a topic tag counts once.
      const sharedCOnly = sharedC.filter((x) => !sharedT.includes((countryByCode(x)?.name ?? "").toLowerCase()));
      const score = sharedT.reduce((s, t) => s + idf(df[0]?.topics[t]), 0) + sharedCOnly.reduce((s, x) => s + 0.8 * idf(df[0]?.countries[x]), 0);
      const names = [...sharedT.map((t) => topicName.get(t)!), ...sharedCOnly.map((x) => countryByCode(x)?.name ?? x)];
      return { id: Number(c.id), primary: c.primary_node, score, names };
    })
    .filter((c) => c.score >= (c.names.length > 1 ? MIN_SCORE : MIN_SINGLE))
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);

  // Embedding similarity as a tie-breaker when both stories have a centroid.
  if (scored.length) {
    const rows = (await sql.query(`select id, centroid from clusters where id = any($1::bigint[]) and centroid is not null`, [
      [story.id, ...scored.map((c) => c.id)],
    ])) as { id: string; centroid: number[] }[];
    const vec = new Map(rows.map((r) => [Number(r.id), r.centroid]));
    const mine = vec.get(story.id);
    if (mine) for (const c of scored) {
      const v = vec.get(c.id);
      if (v) c.score += Math.max(0, cosine(mine, v) - 0.6) * 4;
    }
    scored.sort((a, b) => b.score - a.score);
  }

  // Prefer other desks (the point is cross-category context), at most MAX_PER_DESK from each.
  const myDesk = (story.primary_node ?? "").split("/")[0];
  const perDesk = new Map<string, number>();
  const picked: typeof scored = [];
  for (const pass of [true, false]) {
    for (const c of scored) {
      if (picked.length >= MAX_CONNECTED || picked.includes(c)) continue;
      const desk = (c.primary ?? "").split("/")[0];
      if (pass && desk === myDesk) continue;
      if ((perDesk.get(desk) ?? 0) >= MAX_PER_DESK) continue;
      perDesk.set(desk, (perDesk.get(desk) ?? 0) + 1);
      picked.push(c);
    }
  }

  // ---- implications: curated area relationships from this story's areas
  const mine = new Set(tax.nodes.map((n) => n.node_id));
  const primaryPath = new Set(tax.nodes.filter((n) => n.is_primary).map((n) => n.node_id));
  const edges = IMPLICATIONS.filter((e) => mine.has(e.from) && !mine.has(e.to))
    .sort((a, b) => Number(primaryPath.has(b.from)) - Number(primaryPath.has(a.from)))
    .filter((e, i, all) => all.findIndex((x) => x.to === e.to) === i)
    .slice(0, MAX_IMPLICATIONS + 1);
  const taken = new Set([story.id, ...picked.map((c) => c.id)]);
  const implicationIds: { id: number; reason: string; to: string }[] = [];
  const feeds = await Promise.all(edges.map((e) => getFeed({ node: e.to, sort: "top", limit: 8, windowHours: 48 }).catch(() => [] as Story[])));
  edges.forEach((e, i) => {
    if (implicationIds.length >= MAX_IMPLICATIONS) return;
    // The related story must actually be about the channel the implication runs through.
    const via = new RegExp(`(?<![\\p{L}\\p{N}])(?:${e.via.map(esc).join("|")})(?![\\p{L}\\p{N}])`, "iu");
    const s = feeds[i].find((x) => !taken.has(x.id) && x.summarized_at && via.test(`${x.headline} ${x.summary} ${x.topics.join(" ")}`));
    if (!s) return;
    taken.add(s.id);
    implicationIds.push({ id: s.id, reason: e.reason, to: e.to });
  });

  const stories = picked.length ? await getFeed({ ids: picked.map((c) => c.id), windowHours: WINDOW_H + 24, limit: MAX_CONNECTED }) : [];
  const byId = new Map([...stories, ...feeds.flat()].map((s) => [s.id, s]));

  const out: RelatedItem[] = [];
  for (const c of picked) {
    const s = byId.get(c.id);
    if (!s) continue;
    out.push({ story: s, kind: "connected", reason: `Also involves ${list(c.names.slice(0, 3))}.`, ...placeOf(s.primary_node) });
  }
  for (const m of implicationIds) {
    const s = byId.get(m.id)!;
    out.push({ story: s, kind: "implication", reason: m.reason, ...placeOf(s.primary_node ?? m.to) });
  }
  return out;
}
