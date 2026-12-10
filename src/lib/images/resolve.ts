import { db } from "../db";
import { pageImages, type PageImage } from "./extract";
import { pickFallback, refreshFallbackPool } from "./fallback";
import { probeImage } from "./probe";
import { backoffMinutes, GENERIC_REUSE, judgeImage, MAX_ATTEMPTS, nonPhotoReason } from "./rules";

// Image resolution and repair. For each story without a settled image, gather candidates in
// priority order, validate each one (HTTP status, real image bytes, measured size, not a logo /
// advert / tracking pixel / site-wide default), and store the first good photograph on the story
// with its credit. Runs inside ingestion (a small batch) and from `npm run images` (backfill).
// Never runs on page views.
//
// Priority:
//   1. feed media (media:content > media:thumbnail > enclosure > inline <img>)
//   2. the article page's og:image, then twitter:image, then JSON-LD / image_src (≤ 3 articles)
//   3. the publisher link card a newsroom posted on Bluesky; a photo attached to an X post
//   4. licensed fallback photo (Pexels / Unsplash, only if configured), else desk artwork in the UI

type Source = "rss" | "og" | "twitter" | "jsonld" | "link" | "bluesky" | "x";

interface Candidate {
  url: string;
  original: string;
  source: Source;
  credit: string;
  creditUrl: string;
  alt?: string;
}

interface ItemRow {
  id: string;
  cluster_id: string;
  kind: string;
  connector: string;
  source_name: string;
  url: string;
  link_url: string | null;
  image_url: string | null;
  image_kind: string | null;
}

interface ClusterRow {
  id: string;
  category: string | null;
  desk: string;
  image_status: string | null;
  image_attempts: number;
  image_url: string | null;
  image_illustrative: boolean;
}

export interface ImageRunStats {
  processed: number;
  valid: number;
  missing: number;
  rejected: number;
  failed: number;
  stock: number;
  requests: number;
  errors: string[];
  ms: number;
}

const KIND_RANK: Record<string, number> = { "media:content": 0, "media:thumbnail": 1, enclosure: 2, "content-img": 3 };
const publisherName = (s: string) => s.replace(/ on Bluesky$/, "");

/** Bluesky serves link cards at 1000 px on feed_thumbnail; the same blob is available full size. */
export function upgradeBluesky(url: string): string {
  return url.replace("/img/feed_thumbnail/", "/img/feed_fullsize/");
}

function isArticleUrl(u: string | null): u is string {
  if (!u) return false;
  try {
    const h = new URL(u).hostname;
    return !/(^|\.)(news\.google\.com|x\.com|twitter\.com|bsky\.app|t\.co|youtube\.com|youtu\.be)$/.test(h);
  } catch {
    return false;
  }
}

async function genericUrls(): Promise<Set<string>> {
  const rows = (await db()`
    select image_url from items where image_url is not null and published_at > now() - interval '30 days'
    group by 1 having count(distinct cluster_id) >= ${GENERIC_REUSE}`) as { image_url: string }[];
  return new Set(rows.map((r) => r.image_url));
}

type Verdict =
  | { kind: "valid"; c: Candidate; width: number; height: number; format: string; good: boolean }
  | { kind: "rejected"; reason: string }
  | { kind: "transient"; reason: string };

async function resolveOne(
  cl: ClusterRow,
  items: ItemRow[],
  generic: Set<string>,
  stats: ImageRunStats,
): Promise<{ best: Extract<Verdict, { kind: "valid" }> | null; rejected: string[]; transient: string[]; candidates: number }> {
  const tested = new Set<string>();
  const rejected: string[] = [];
  const transient: string[] = [];
  let best: Extract<Verdict, { kind: "valid" }> | null = null;
  let candidates = 0;

  const check = async (c: Candidate): Promise<boolean> => {
    if (tested.has(c.url)) return false;
    tested.add(c.url);
    candidates++;
    const host = (() => { try { return new URL(c.url).hostname; } catch { return "?"; } })();
    const bad = nonPhotoReason(c.url) ?? (generic.has(c.url) || generic.has(c.original) ? "site-wide default image (same picture on many stories)" : null);
    if (bad) { rejected.push(`${c.source}@${host}: ${bad}`); return false; }
    stats.requests++;
    const p = await probeImage(c.url);
    if (!p.ok) {
      (p.transient ? transient : rejected).push(`${c.source}@${host}: ${p.error}`);
      return false;
    }
    const j = judgeImage(p.format, p.width, p.height);
    if (!j.ok) { rejected.push(`${c.source}@${host}: ${j.reason}`); return false; }
    const v = { kind: "valid" as const, c, width: p.width!, height: p.height!, format: p.format!, good: j.good };
    if (!best || (!best.good && v.width > best.width)) best = v;
    return j.good;
  };

  // 1. Feed media from press items.
  const feedItems = items
    .filter((i) => i.kind === "press" && i.image_url && i.connector === "rss")
    .sort((a, b) => (KIND_RANK[a.image_kind ?? ""] ?? 4) - (KIND_RANK[b.image_kind ?? ""] ?? 4));
  for (const i of feedItems) {
    if (await check({ url: i.image_url!, original: i.image_url!, source: "rss", credit: i.source_name, creditUrl: i.url })) return { best, rejected, transient, candidates };
  }

  // 2. Article pages: press articles first, then articles linked from social posts.
  const pages: { url: string; credit: string }[] = [];
  for (const i of items) {
    const u = i.kind === "press" ? i.url : i.link_url;
    if (isArticleUrl(u) && !pages.some((p) => p.url === u)) {
      let credit = publisherName(i.source_name);
      if (i.kind === "x") { try { credit = new URL(u).hostname.replace(/^www\./, ""); } catch { /* keep */ } }
      pages.push({ url: u, credit });
    }
  }
  for (const pg of pages.slice(0, 3)) {
    stats.requests++;
    const r = await pageImages(pg.url);
    if (!r.ok) {
      const host = new URL(pg.url).hostname;
      (r.transient ? transient : rejected).push(`page@${host}: ${r.error}`);
      continue;
    }
    if (!r.images.length) rejected.push(`page@${new URL(pg.url).hostname}: no image metadata`);
    for (const im of r.images as PageImage[]) {
      if (await check({ url: im.url, original: im.original, source: im.source, credit: pg.credit, creditUrl: pg.url, alt: im.alt })) {
        return { best, rejected, transient, candidates };
      }
    }
  }

  // 3. Social images: Bluesky link cards (the publisher's own preview image), then X photos.
  const social = items
    .filter((i) => i.image_url && (i.kind === "bluesky" || i.kind === "x"))
    .sort((a, b) => (a.kind === "bluesky" ? 0 : 1) - (b.kind === "bluesky" ? 0 : 1));
  for (const i of social) {
    const url = i.kind === "bluesky" ? upgradeBluesky(i.image_url!) : i.image_url!;
    const c: Candidate = i.kind === "bluesky"
      ? { url, original: i.image_url!, source: "bluesky", credit: publisherName(i.source_name), creditUrl: i.link_url ?? i.url }
      : { url, original: i.image_url!, source: "x", credit: `${i.source_name} on X`, creditUrl: i.url };
    if (await check(c)) return { best, rejected, transient, candidates };
  }
  return { best, rejected, transient, candidates };
}

/**
 * Resolve images for a batch of stories. `ids` targets specific stories (admin retry / browser
 * reports); otherwise the queue is: rechecks, never-resolved, failed-and-due, and missing/rejected
 * stories that have received new reports since the last look.
 */
export async function resolveImages(opts: {
  trigger: "ingest" | "backfill" | "admin";
  limit?: number;
  budgetMs?: number;
  days?: number;
  ids?: number[];
  concurrency?: number;
}): Promise<ImageRunStats> {
  const t0 = Date.now();
  const sql = db();
  const stats: ImageRunStats = { processed: 0, valid: 0, missing: 0, rejected: 0, failed: 0, stock: 0, requests: 0, errors: [], ms: 0 };
  const limit = opts.limit ?? 40;
  const deadline = t0 + (opts.budgetMs ?? 60_000);
  const run = (await sql`insert into image_runs (trigger) values (${opts.trigger}) returning id`) as { id: string }[];

  const deskSql = `coalesce(nullif(split_part(c.primary_node, '/', 1), ''), case c.desk when 'geo' then 'geopolitics' else 'technology' end)`;
  const clusters = (opts.ids?.length
    ? await sql.query(
        `select c.id, c.category, ${deskSql} as desk, c.image_status, c.image_attempts, c.image_url, c.image_illustrative
         from clusters c where c.id = any($1::bigint[])`,
        [opts.ids],
      )
    : await sql.query(
        `select c.id, c.category, ${deskSql} as desk, c.image_status, c.image_attempts, c.image_url, c.image_illustrative
         from clusters c
         where c.relevant and c.summarized_at is not null and c.merged_into is null
           and c.last_item_at > now() - make_interval(days => $2)
           and (c.image_status is null
             or (c.image_status in ('failed', 'recheck') and coalesce(c.image_next_try, now()) <= now())
             or (c.image_status in ('missing', 'rejected') and c.image_attempts < ${MAX_ATTEMPTS + 1}
                 and c.last_item_at > coalesce(c.image_fetched_at, 'epoch')))
         order by (c.image_status = 'recheck') desc nulls last, c.importance desc, c.last_item_at desc
         limit $1`,
        [limit, opts.days ?? 3],
      )) as ClusterRow[];

  if (!clusters.length) {
    await sql`update image_runs set finished_at = now() where id = ${Number(run[0].id)}`;
    stats.ms = Date.now() - t0;
    return stats;
  }
  const ids = clusters.map((c) => Number(c.id));
  const items = (await sql`
    select id, cluster_id, kind, connector, source_name, url, link_url, image_url, image_kind
    from items where cluster_id = any(${ids}::bigint[]) order by published_at`) as ItemRow[];
  const byCluster = new Map<string, ItemRow[]>();
  for (const i of items) byCluster.set(String(i.cluster_id), [...(byCluster.get(String(i.cluster_id)) ?? []), i]);
  const generic = await genericUrls();
  if (clusters.some((c) => c.image_status !== "valid")) {
    try { await refreshFallbackPool(stats.errors); } catch (e) { stats.errors.push(`[pool] ${(e as Error).message}`); }
  }

  let next = 0;
  const worker = async () => {
    while (next < clusters.length && Date.now() < deadline) {
      const cl = clusters[next++];
      const id = Number(cl.id);
      try {
        const r = await resolveOne(cl, byCluster.get(String(cl.id)) ?? [], generic, stats);
        stats.processed++;
        if (r.best) {
          const { c, width, height, format } = r.best;
          await sql`
            update clusters set image_status = 'valid', image_url = ${c.url}, original_image_url = ${c.original},
              image_source = ${c.source}, image_credit = ${c.credit}, image_credit_url = ${c.creditUrl},
              image_illustrative = false, image_alt = ${c.alt ?? null}, image_width = ${width}, image_height = ${height},
              image_format = ${format}, image_validated_at = now(), image_fetched_at = now(), image_attempts = 0,
              image_next_try = null, image_error = null
            where id = ${id}`;
          stats.valid++;
          continue;
        }
        // No usable photo. Transient failures are retried with backoff; otherwise settle as missing/rejected.
        const attempts = (cl.image_attempts ?? 0) + 1;
        const retry = r.transient.length > 0 && attempts < MAX_ATTEMPTS;
        const status = retry ? "failed" : r.candidates === 0 ? "missing" : "rejected";
        const error = [...r.transient, ...r.rejected].slice(0, 6).join("; ").slice(0, 900) || "no image metadata in any source";
        const keepStock = cl.image_illustrative && cl.image_url;
        const stock = keepStock ? null : await pickFallback(cl.desk, cl.category, id);
        await sql`
          update clusters set image_status = ${status}, image_fetched_at = now(), image_attempts = ${attempts},
            image_next_try = ${retry ? new Date(Date.now() + backoffMinutes(attempts) * 60e3).toISOString() : null},
            image_error = ${error},
            image_validated_at = case when ${cl.image_status === "valid" || cl.image_status === "recheck"} then null else image_validated_at end,
            image_url = case when ${!!stock} then ${stock?.url ?? null} when image_illustrative then image_url else null end,
            image_source = case when ${!!stock} then ${stock?.provider ?? null} when image_illustrative then image_source else null end,
            image_credit = case when ${!!stock} then ${stock?.credit ?? null} when image_illustrative then image_credit else null end,
            image_credit_url = case when ${!!stock} then ${stock?.credit_url ?? null} when image_illustrative then image_credit_url else null end,
            image_alt = case when ${!!stock} then ${stock?.alt ?? null} when image_illustrative then image_alt else null end,
            image_width = case when ${!!stock} then ${stock?.width ?? null}::int when image_illustrative then image_width else null end,
            image_height = case when ${!!stock} then ${stock?.height ?? null}::int when image_illustrative then image_height else null end,
            image_illustrative = case when ${!!stock} then true else image_illustrative end
          where id = ${id}`;
        if (stock) stats.stock++;
        stats[status]++;
      } catch (e) {
        stats.errors.push(`[image ${id}] ${(e as Error).message.slice(0, 120)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 6 }, worker));
  stats.ms = Date.now() - t0;
  await sql`
    update image_runs set finished_at = now(), processed = ${stats.processed}, valid = ${stats.valid}, missing = ${stats.missing},
      rejected = ${stats.rejected}, failed = ${stats.failed}, stock = ${stats.stock}, requests = ${stats.requests},
      errors = ${JSON.stringify(stats.errors.slice(0, 20))}::jsonb
    where id = ${Number(run[0].id)}`;
  return stats;
}

/** A browser could not load a story's image: queue a server-side re-check (never deletes on its own). */
export async function reportBrokenImage(id: number): Promise<void> {
  await db()`
    update clusters set image_reports = image_reports + 1, image_status = 'recheck', image_next_try = now()
    where id = ${id} and image_status = 'valid'
      and coalesce(image_validated_at, 'epoch') < now() - interval '30 minutes'`;
}
