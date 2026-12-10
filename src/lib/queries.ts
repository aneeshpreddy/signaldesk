import type { Desk } from "./config";
import { db } from "./db";
import { TRENDING_STOPLIST, type Rule, type Section } from "./sections";

export interface StoryItem {
  id: number;
  kind: "press" | "x" | "bluesky";
  source_name: string;
  url: string;
  title: string;
  snippet: string | null;
  published_at: string;
  image_url: string | null;
}

export interface StoryImage {
  url: string;
  /** "publisher" = the source's own image (feed media, og:image, link card). "stock" = licensed, illustrative. */
  kind: "publisher" | "stock";
  credit: string;
  creditUrl: string | null;
  illustrative: boolean;
  /** Measured pixel size (validated images only). */
  width?: number | null;
  height?: number | null;
  /** Publisher-supplied alt text, if any. */
  alt?: string | null;
  /** Extraction path ('rss', 'og', 'bluesky' …) or stock provider ('pexels', 'unsplash'). */
  source?: string | null;
  /** True once the server has checked the file (status, type, size). */
  validated: boolean;
}

export interface Story {
  id: number;
  desk: Desk;
  headline: string | null;
  summary: string | null;
  bullets: string[];
  impact: string | null;
  category: string | null;
  importance: number;
  item_count: number;
  source_count: number;
  x_count: number;
  origin: string | null;
  first_published_at: string;
  last_item_at: string;
  summarized_at: string | null;
  merged_into: number | null;
  fallback_title: string;
  fallback_snippet: string | null;
  topics: string[];
  is_breaking: boolean;
  is_developing: boolean;
  source_names: string[];
  image: StoryImage | null;
  /** Deepest node of the story's primary taxonomy path (see taxonomy.ts), once classified. */
  primary_node: string | null;
  /** Only populated by getStory (the detail page); feed queries leave it empty to keep pages light. */
  items: StoryItem[];
}

export interface FeedFilter {
  desk?: Desk;
  category?: string;
  categories?: string[];
  topic?: string;
  q?: string;
  multi?: boolean;
  label?: "breaking" | "developing";
  sort?: "top" | "latest" | "sources";
  limit?: number;
  windowHours?: number;
  excludeIds?: number[];
  withImageFirst?: boolean;
  /** Coverage-area rules: a story matches if any rule matches (see sections.ts). */
  rules?: Rule[];
  /** Taxonomy node id: stories linked to it (primary or secondary). */
  node?: string;
  /** ISO country code: stories naming the country (score >= countryMin, default 2). */
  country?: string;
  countryMin?: number;
  /** Stories carrying any of these topic tags (case-insensitive). */
  topicsAny?: string[];
  /** Only these story ids. */
  ids?: number[];
}

const reEscape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** SQL for coverage rules; `p` registers a bind parameter and returns its placeholder. */
export function rulesSql(rules: Rule[], p: (v: unknown) => string): string {
  const any = rules.map((r) => {
    const all: string[] = [];
    if (r.desk) all.push(`c.desk = ${p(r.desk)}`);
    if (r.categories?.length) all.push(`c.category = any(${p(r.categories)}::text[])`);
    if (r.topic) all.push(`exists (select 1 from jsonb_array_elements_text(c.topics) t where lower(t) = lower(${p(r.topic)}))`);
    if (r.terms?.length) {
      // Postgres word boundaries: \m start of word, \M end of word.
      const re = p(`\\m(${r.terms.map(reEscape).join("|")})\\M`);
      all.push(`(c.headline ~* ${re} or c.summary ~* ${re} or c.topics::text ~* ${re})`);
    }
    return all.length ? `(${all.join(" and ")})` : "true";
  });
  return any.length ? `(${any.join(" or ")})` : "true";
}

const BREAKING_SQL = `(c.first_published_at > now() - interval '2 hours' and (c.importance >= 4 or c.source_count >= 3))`;
// Developing = an older story that is still drawing new reports (2+ in the last 3 hours).
const DEVELOPING_SQL = `(not ${BREAKING_SQL} and c.first_published_at < now() - interval '1 hour'
  and (select count(*) from items i where i.cluster_id = c.id and i.published_at > now() - interval '3 hours') >= 2)`;

// Best publisher image: the source's own article image first, then link-card (Bluesky) and X photos.
const ITEM_IMAGE_SQL = `(select json_build_object('url', i.image_url, 'source', i.source_name, 'href', i.url)
   from items i where i.cluster_id = c.id and i.image_url is not null
   order by case i.kind when 'press' then 0 when 'bluesky' then 1 else 2 end, i.published_at limit 1)`;

const BASE_COLUMNS = `
  c.id, c.desk, c.headline, c.summary, c.bullets, c.impact, c.category, c.importance, c.item_count, c.source_count,
  c.x_count, c.origin, c.first_published_at, c.last_item_at, c.summarized_at, c.topics, c.merged_into, c.primary_node,
  c.image_url as c_image_url, c.image_credit as c_image_credit, c.image_credit_url as c_image_credit_url,
  c.image_status, c.image_source, c.image_alt, c.image_width, c.image_height, c.image_illustrative,
  ${BREAKING_SQL} as is_breaking, ${DEVELOPING_SQL} as is_developing,
  case when c.image_status is null then ${ITEM_IMAGE_SQL} end as item_image,
  (select title from items where cluster_id = c.id order by published_at limit 1) as fallback_title,
  (select snippet from items where cluster_id = c.id order by published_at limit 1) as fallback_snippet,
  coalesce((select array_agg(n) from (select regexp_replace(source_name, ' on Bluesky$', '') n, min(published_at) p
     from items where cluster_id = c.id group by 1 order by p limit 5) s), '{}') as source_names`;

const ITEMS_COLUMN = `
  coalesce((select json_agg(json_build_object('id', i.id, 'kind', i.kind, 'source_name', i.source_name, 'url', i.url,
      'title', i.title, 'snippet', i.snippet, 'published_at', i.published_at, 'image_url', i.image_url) order by i.published_at)
    from items i where i.cluster_id = c.id), '[]') as items`;

type Row = Record<string, unknown>;

function toStory(r: Row): Story {
  // 1. validated image chosen by the image pipeline (src/lib/images/resolve.ts);
  // 2. a licensed, illustrative fallback photo; 3. for stories the pipeline has not reached yet,
  // the feed's own image, unvalidated (the browser falls back if it fails). Otherwise null, and
  // the UI draws the desk artwork.
  const item = r.item_image as { url: string; source: string; href: string } | null;
  let image: StoryImage | null = null;
  const num = (v: unknown) => (v == null ? null : Number(v));
  if (r.c_image_url && (r.image_status === "valid" || r.image_illustrative)) {
    const stock = Boolean(r.image_illustrative);
    image = {
      url: String(r.c_image_url),
      kind: stock ? "stock" : "publisher",
      credit: String(r.c_image_credit ?? (stock ? "Licensed photo" : "Publisher")),
      creditUrl: (r.c_image_credit_url as string) ?? null,
      illustrative: stock,
      width: num(r.image_width),
      height: num(r.image_height),
      alt: (r.image_alt as string) ?? null,
      source: (r.image_source as string) ?? null,
      validated: true,
    };
  } else if (item?.url) {
    image = {
      url: item.url,
      kind: "publisher",
      credit: String(item.source).replace(/ on Bluesky$/, ""),
      creditUrl: item.href,
      illustrative: false,
      validated: false,
    };
  }
  return {
    ...(r as unknown as Story),
    id: Number(r.id),
    topics: (r.topics as string[]) ?? [],
    source_names: (r.source_names as string[]) ?? [],
    items: (r.items as StoryItem[]) ?? [],
    image,
  };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function getFeed(f: FeedFilter): Promise<Story[]> {
  const where = ["c.relevant", "c.triaged", "c.last_item_at > now() - make_interval(hours => $1)"];
  const params: unknown[] = [f.windowHours ?? 36];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.desk) where.push(`c.desk = ${p(f.desk)}`);
  if (f.category) where.push(`c.category = ${p(f.category)}`);
  if (f.categories?.length) where.push(`c.category = any(${p(f.categories)}::text[])`);
  if (f.topic) {
    const t = p(f.topic);
    const re = p(`\\m${escapeRe(f.topic)}\\M`);
    where.push(`(exists (select 1 from jsonb_array_elements_text(c.topics) t where lower(t) = lower(${t}))
      or c.headline ~* ${re} or c.summary ~* ${re})`);
  }
  if (f.rules?.length) where.push(rulesSql(f.rules, p));
  let boost = "";
  if (f.node) {
    const n = p(f.node);
    where.push(`exists (select 1 from story_categories sc where sc.cluster_id = c.id and sc.node_id = ${n})`);
    // On a desk or subcategory page, stories filed there primarily outrank passing mentions.
    boost = ` + coalesce((select case when sc.is_primary then 2 else 0 end from story_categories sc
      where sc.cluster_id = c.id and sc.node_id = ${n}), 0)`;
  }
  if (f.country)
    where.push(`exists (select 1 from story_countries sx where sx.cluster_id = c.id and sx.country = ${p(f.country)}
      and sx.score >= ${p(f.countryMin ?? 2)})`);
  if (f.topicsAny?.length)
    where.push(`exists (select 1 from jsonb_array_elements_text(c.topics) t where lower(t) = any(${p(f.topicsAny.map((t) => t.toLowerCase()))}::text[]))`);
  if (f.multi) where.push("c.source_count >= 2");
  if (f.label === "breaking") where.push(BREAKING_SQL);
  if (f.label === "developing") where.push(DEVELOPING_SQL);
  if (f.ids) where.push(`c.id = any(${p(f.ids)}::bigint[])`);
  if (f.excludeIds?.length) where.push(`not (c.id = any(${p(f.excludeIds)}::bigint[]))`);
  if (f.q) {
    const q = p(`%${f.q}%`);
    where.push(`(c.headline ilike ${q} or c.summary ilike ${q} or c.category ilike ${q} or c.topics::text ilike ${q}
      or exists (select 1 from items i where i.cluster_id = c.id and (i.title ilike ${q} or i.source_name ilike ${q})))`);
  }
  // "Top": importance and corroboration, decayed by age. "Latest": newest activity. "Sources": most corroborated.
  const top = `(c.importance + least(c.source_count, 6) * 0.7 + case when c.summarized_at is null then -1.5 else 0 end${boost})
          / power(extract(epoch from (now() - c.last_item_at)) / 3600 + 2, 0.7)`;
  const order =
    f.sort === "latest" ? "c.last_item_at desc" : f.sort === "sources" ? "c.source_count desc, c.last_item_at desc" : `${top} desc`;
  const limit = p(f.limit ?? 40);
  const rows = (await db().query(
    `select ${BASE_COLUMNS} from clusters c where ${where.join(" and ")} order by ${order} limit ${limit}`,
    params,
  )) as Row[];
  return rows.map(toStory);
}

export function sectionFilter(s: Section): Pick<FeedFilter, "rules"> {
  return { rules: s.rules };
}

/** Stories per coverage area in the last `hours`, in one query. */
export async function getCoverageCounts(sections: Section[], hours = 24): Promise<Record<string, number>> {
  const params: unknown[] = [hours];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const cols = sections.map((s, i) => `count(*) filter (where ${rulesSql(s.rules, p)})::int as a${i}`).join(", ");
  const [row] = (await db().query(
    `select ${cols} from clusters c
     where c.relevant and c.triaged and c.merged_into is null and c.last_item_at > now() - make_interval(hours => $1)`,
    params,
  )) as Record<string, number>[];
  return Object.fromEntries(sections.map((s, i) => [s.slug, Number(row?.[`a${i}`] ?? 0)]));
}

/** Each story's Quick Brief with citation markers stripped, for digests. Stories without one are absent. */
export async function getQuickBriefs(ids: number[]): Promise<Record<number, string>> {
  if (!ids.length) return {};
  const rows = (await db().query(
    `select id, briefing->>'quick_brief' as q from clusters where id = any($1::bigint[]) and briefing is not null`,
    [ids],
  )) as { id: string; q: string | null }[];
  return Object.fromEntries(rows.filter((r) => r.q).map((r) => [Number(r.id), r.q!.replace(/\s*\[\d+(?:,\s*\d+)*\]/g, "").trim()]));
}

export async function getStory(id: number): Promise<Story | null> {
  const rows = (await db().query(`select ${BASE_COLUMNS}, ${ITEMS_COLUMN} from clusters c where c.id = $1`, [id])) as Row[];
  return rows[0] ? toStory(rows[0]) : null;
}

export async function getRelated(story: Story, limit = 4): Promise<Story[]> {
  // Shared topic first, then same category.
  const rows = (await db().query(
    `select ${BASE_COLUMNS} from clusters c
     where c.relevant and c.triaged and c.summarized_at is not null and c.id <> $1
       and c.last_item_at > now() - interval '48 hours'
       and (c.topics ?| $2::text[] or c.category = $3)
     order by (c.topics ?| $2::text[]) desc, c.last_item_at desc limit $4`,
    [story.id, story.topics.length ? story.topics : ["__none__"], story.category ?? "__none__", limit],
  )) as Row[];
  return rows.map(toStory);
}

export interface SiteStatus {
  lastRunAt: string | null;
  lastRunStatus: string | null;
  items24h: number;
  stories24h: number;
  multi24h: number;
  sources24h: number;
}

export async function getStatus(): Promise<SiteStatus> {
  const [row] = await db()`
    select
      (select finished_at from ingest_runs where status in ('ok','partial') order by started_at desc limit 1) as last_run_at,
      (select status from ingest_runs where finished_at is not null order by started_at desc limit 1) as last_status,
      (select count(*) from items where fetched_at > now() - interval '24 hours') as items24h,
      (select count(*) from clusters where relevant and triaged and last_item_at > now() - interval '24 hours') as stories24h,
      (select count(*) from clusters where relevant and triaged and source_count >= 2 and last_item_at > now() - interval '24 hours') as multi24h,
      (select count(distinct source_name) from items where fetched_at > now() - interval '24 hours') as sources24h`;
  return {
    lastRunAt: row.last_run_at,
    lastRunStatus: row.last_status,
    items24h: Number(row.items24h),
    stories24h: Number(row.stories24h),
    multi24h: Number(row.multi24h),
    sources24h: Number(row.sources24h),
  };
}

export async function getCategoryCounts(desk?: Desk): Promise<Record<string, number>> {
  const rows = (await db().query(
    `select category, count(*)::int as n from clusters
     where relevant and triaged and category is not null and last_item_at > now() - interval '36 hours'
       ${desk ? "and desk = $1" : ""}
     group by category`,
    desk ? [desk] : [],
  )) as { category: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.category, r.n]));
}

export interface TrendingTopic {
  topic: string;
  stories: number;   // stories carrying the tag, last 12h
  previous: number;  // stories carrying the tag, the 12h before
  sources: number;   // total reports across those stories
}

/** Topic tags ranked by stories in the last 12h, with the prior 12h for growth. */
export async function getTrending(limit = 10): Promise<TrendingTopic[]> {
  const rows = (await db()`
    with t as (
      select tag, c.last_item_at, c.item_count from clusters c, jsonb_array_elements_text(c.topics) tag
      where c.relevant and c.triaged and c.last_item_at > now() - interval '24 hours'
    )
    select tag as topic,
      count(*) filter (where last_item_at > now() - interval '12 hours')::int as stories,
      count(*) filter (where last_item_at <= now() - interval '12 hours')::int as previous,
      coalesce(sum(item_count) filter (where last_item_at > now() - interval '12 hours'), 0)::int as sources
    from t group by tag
    having count(*) filter (where last_item_at > now() - interval '12 hours') >= 2
    order by stories desc, sources desc limit ${limit + TRENDING_STOPLIST.size}`) as TrendingTopic[];
  return rows.filter((r) => !TRENDING_STOPLIST.has(r.topic.toLowerCase())).slice(0, limit);
}

export interface SearchSuggestion {
  stories: { id: number; headline: string; category: string | null; last_item_at: string; source_count: number }[];
  topics: { topic: string; n: number }[];
  sections: import("./searchIndex").SectionHit[];
  countries: import("./searchIndex").CountryHit[];
}

/** Fast typeahead: headline/summary/topic/source matches, newest-relevant first. */
export async function suggest(q: string): Promise<SearchSuggestion> {
  const like = `%${q}%`;
  const [stories, topics] = await Promise.all([
    db().query(
      `select c.id, coalesce(c.headline, (select title from items where cluster_id = c.id order by published_at limit 1)) as headline,
         c.category, c.primary_node, c.last_item_at, c.source_count
       from clusters c
       where c.relevant and c.triaged and c.last_item_at > now() - interval '48 hours'
         and (c.headline ilike $1 or c.summary ilike $1 or c.category ilike $1 or c.topics::text ilike $1
              or exists (select 1 from items i where i.cluster_id = c.id and (i.title ilike $1 or i.source_name ilike $1)))
       order by (c.headline ilike $1) desc, c.importance desc, c.last_item_at desc limit 6`,
      [like],
    ),
    db().query(
      `select tag as topic, count(*)::int as n from clusters c, jsonb_array_elements_text(c.topics) tag
       where c.relevant and c.last_item_at > now() - interval '36 hours' and tag ilike $1
       group by tag order by n desc limit 4`,
      [like],
    ),
  ]);
  const { matchCountries, matchSections } = await import("./searchIndex");
  const { nodeById, nodeShort } = await import("./taxonomy");
  return {
    stories: (stories as (SearchSuggestion["stories"][number] & { primary_node: string | null })[]).map(({ primary_node, ...r }) => {
      const n = nodeById(primary_node);
      return { ...r, id: Number(r.id), category: n ? nodeShort(n) : r.category };
    }),
    topics: topics as SearchSuggestion["topics"],
    sections: matchSections(q, 3),
    countries: matchCountries(q, 2),
  };
}

/** All topic tags in the window, for the browse page. */
export async function getAllTopics(limit = 60): Promise<{ topic: string; n: number }[]> {
  return (await db()`
    select tag as topic, count(*)::int as n from clusters c, jsonb_array_elements_text(c.topics) tag
    where c.relevant and c.triaged and c.last_item_at > now() - interval '36 hours'
    group by tag having count(*) >= 2 order by n desc, tag limit ${limit}`) as { topic: string; n: number }[];
}

export interface StoredBriefing {
  briefing: import("./briefing/types").Briefing | null;
  version: number;
  at: string | null;
  attempts: number;
}

/** The story page's editorial briefing (kept out of feed queries: it is large). */
export async function getBriefing(id: number): Promise<StoredBriefing> {
  const [r] = (await db()`
    select briefing, briefing_version, briefing_at, briefing_attempts from clusters where id = ${id}`) as {
    briefing: StoredBriefing["briefing"]; briefing_version: number; briefing_at: string | null; briefing_attempts: number;
  }[];
  return { briefing: r?.briefing ?? null, version: r?.briefing_version ?? 0, at: r?.briefing_at ?? null, attempts: r?.briefing_attempts ?? 0 };
}

// ---------------------------------------------------------------------------- taxonomy & countries

/** Live stories per taxonomy node in the window, in one query. */
export async function getNodeCounts(hours = 24): Promise<Record<string, number>> {
  const rows = (await db().query(
    `select sc.node_id, count(*)::int as n from story_categories sc join clusters c on c.id = sc.cluster_id
     where c.relevant and c.triaged and c.merged_into is null and c.last_item_at > now() - make_interval(hours => $1)
     group by sc.node_id`,
    [hours],
  )) as { node_id: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.node_id, r.n]));
}

/** Stories naming each country (score >= 2) in the window. */
export async function getCountryCounts(hours = 72): Promise<Record<string, number>> {
  const rows = (await db().query(
    `select sx.country, count(*)::int as n from story_countries sx join clusters c on c.id = sx.cluster_id
     where sx.score >= 2 and c.relevant and c.triaged and c.merged_into is null
       and c.last_item_at > now() - make_interval(hours => $1)
     group by sx.country`,
    [hours],
  )) as { country: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.country, r.n]));
}

export interface StoryTaxonomy {
  nodes: { node_id: string; is_primary: boolean; score: number }[];
  countries: { country: string; score: number }[];
}

export async function getStoryTaxonomy(id: number): Promise<StoryTaxonomy> {
  const [nodes, countries] = await Promise.all([
    db()`select node_id, is_primary, score from story_categories where cluster_id = ${id} order by is_primary desc, score desc`,
    db()`select country, score from story_countries where cluster_id = ${id} order by score desc`,
  ]);
  return { nodes: nodes as StoryTaxonomy["nodes"], countries: countries as StoryTaxonomy["countries"] };
}

/** Countries most often named alongside `code` (score >= 2 on both sides). */
export async function getCoCountries(code: string, hours = 72, limit = 8): Promise<{ country: string; n: number }[]> {
  return (await db().query(
    `select b.country, count(*)::int as n
     from story_countries a join story_countries b on b.cluster_id = a.cluster_id and b.country <> a.country
     join clusters c on c.id = a.cluster_id
     where a.country = $1 and a.score >= 2 and b.score >= 2 and c.relevant and c.merged_into is null
       and c.last_item_at > now() - make_interval(hours => $2)
     group by b.country order by n desc limit $3`,
    [code, hours, limit],
  )) as { country: string; n: number }[];
}

/** Topic tags inside a node or country, ranked by stories in the window. */
export async function getScopedTopics(
  scope: { node?: string; country?: string },
  hours = 72,
  limit = 10,
): Promise<{ topic: string; n: number }[]> {
  const params: unknown[] = [hours, limit];
  let where = "true";
  if (scope.node) {
    params.push(scope.node);
    where = `exists (select 1 from story_categories sc where sc.cluster_id = c.id and sc.node_id = $3)`;
  } else if (scope.country) {
    params.push(scope.country);
    where = `exists (select 1 from story_countries sx where sx.cluster_id = c.id and sx.country = $3 and sx.score >= 2)`;
  }
  const rows = (await db().query(
    `select tag as topic, count(*)::int as n from clusters c, jsonb_array_elements_text(c.topics) tag
     where c.relevant and c.triaged and c.merged_into is null and c.last_item_at > now() - make_interval(hours => $1)
       and ${where}
     group by tag order by n desc, tag limit $2`,
    params,
  )) as { topic: string; n: number }[];
  return rows.filter((r) => !TRENDING_STOPLIST.has(r.topic.toLowerCase()));
}

export { topicSlug } from "./text";

/** Resolve a /topics/[slug] to the tag spellings stories actually use (most common first). */
export async function resolveTopic(slug: string): Promise<{ name: string; variants: string[] } | null> {
  const rows = (await db().query(
    `select tag, count(*)::int as n from clusters c, jsonb_array_elements_text(c.topics) tag
     where c.relevant and c.last_item_at > now() - interval '30 days'
       and trim(both '-' from regexp_replace(replace(lower(tag), '&', ' and '), '[^a-z0-9]+', '-', 'g')) = $1
     group by tag order by n desc`,
    [slug],
  )) as { tag: string; n: number }[];
  return rows.length ? { name: rows[0].tag, variants: rows.map((r) => r.tag) } : null;
}

/** Countries most named in a node's stories (score >= 3: headline or tags). */
export async function getScopedCountries(node: string, hours = 72, limit = 8): Promise<{ country: string; n: number }[]> {
  return (await db().query(
    `select sx.country, count(*)::int as n from story_countries sx
     join story_categories sc on sc.cluster_id = sx.cluster_id and sc.node_id = $1
     join clusters c on c.id = sx.cluster_id
     where sx.score >= 3 and c.relevant and c.triaged and c.merged_into is null
       and c.last_item_at > now() - make_interval(hours => $2)
     group by sx.country order by n desc limit $3`,
    [node, hours, limit],
  )) as { country: string; n: number }[];
}
