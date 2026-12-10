import type { Desk } from "./config";
import { db } from "./db";

export interface StoryItem {
  id: number;
  kind: "press" | "x" | "bluesky";
  source_name: string;
  url: string;
  title: string;
  snippet: string | null;
  published_at: string;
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
  fallback_title: string;
  fallback_snippet: string | null;
  items: StoryItem[];
}

export interface FeedFilter {
  desk?: Desk;
  category?: string;
  q?: string;
  multi?: boolean;
  sort?: "top" | "latest";
  limit?: number;
  windowHours?: number;
}

const STORY_COLUMNS = `
  c.id, c.desk, c.headline, c.summary, c.bullets, c.impact, c.category, c.importance, c.item_count, c.source_count,
  c.x_count, c.origin, c.first_published_at, c.last_item_at, c.summarized_at,
  (select title from items where cluster_id = c.id order by published_at limit 1) as fallback_title,
  (select snippet from items where cluster_id = c.id order by published_at limit 1) as fallback_snippet,
  coalesce((select json_agg(json_build_object('id', i.id, 'kind', i.kind, 'source_name', i.source_name, 'url', i.url,
      'title', i.title, 'snippet', i.snippet, 'published_at', i.published_at) order by i.published_at)
    from items i where i.cluster_id = c.id), '[]') as items`;

export async function getFeed(f: FeedFilter): Promise<Story[]> {
  const where = ["c.relevant", "c.triaged", "c.last_item_at > now() - make_interval(hours => $1)"];
  const params: unknown[] = [f.windowHours ?? 36];
  if (f.desk) {
    params.push(f.desk);
    where.push(`c.desk = $${params.length}`);
  }
  if (f.category) {
    params.push(f.category);
    where.push(`c.category = $${params.length}`);
  }
  if (f.multi) where.push("c.source_count >= 2");
  if (f.q) {
    params.push(`%${f.q}%`);
    const p = `$${params.length}`;
    where.push(`(c.headline ilike ${p} or c.summary ilike ${p} or exists (select 1 from items i where i.cluster_id = c.id and (i.title ilike ${p} or i.source_name ilike ${p})))`);
  }
  // "Top": importance and corroboration, decayed by age. "Latest": newest activity first.
  const order =
    f.sort === "latest"
      ? "c.last_item_at desc"
      : `(c.importance + least(c.source_count, 6) * 0.7 + case when c.summarized_at is null then -1.5 else 0 end)
          / power(extract(epoch from (now() - c.last_item_at)) / 3600 + 2, 0.7) desc`;
  params.push(f.limit ?? 60);
  const rows = await db().query(
    `select ${STORY_COLUMNS} from clusters c where ${where.join(" and ")} order by ${order} limit $${params.length}`,
    params,
  );
  return rows as unknown as Story[];
}

export async function getStory(id: number): Promise<Story | null> {
  const rows = await db().query(`select ${STORY_COLUMNS} from clusters c where c.id = $1`, [id]);
  return (rows[0] as unknown as Story) ?? null;
}

export async function getRelated(story: Story, limit = 5): Promise<Story[]> {
  if (!story.category) return [];
  const rows = await db().query(
    `select ${STORY_COLUMNS} from clusters c
     where c.relevant and c.triaged and c.summarized_at is not null and c.category = $1 and c.id <> $2
       and c.last_item_at > now() - interval '48 hours'
     order by c.last_item_at desc limit $3`,
    [story.category, story.id, limit],
  );
  return rows as unknown as Story[];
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
