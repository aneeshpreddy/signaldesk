import { db } from "../db";
import { generateJson, type LlmStats } from "../gemini";
import { BROWSER_UA, cleanImageUrl, fetchWithTimeout } from "../sources/types";

// Post-summary enrichment, all best-effort and bounded so a run stays inside its time budget:
//   1. topic tags for stories summarised before topics existed (backfill)
//   2. og:image for leading stories whose sources carried no image
//   3. optional Pexels stock photo (only with PEXELS_API_KEY), always labelled illustrative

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

const OG_RE = [
  /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]*content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image(?::secure_url)?["']/i,
  /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]*content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]*name=["']twitter:image(?::src)?["']/i,
];

async function ogImage(url: string): Promise<string | null> {
  const r = await fetchWithTimeout(url, { headers: { "User-Agent": BROWSER_UA, Accept: "text/html" }, redirect: "follow" }, 5000);
  if (!r.ok || !/html/i.test(r.headers.get("content-type") ?? "")) return null;
  // The <head> is all we need; cap what we read.
  const reader = r.body?.getReader();
  if (!reader) return null;
  let html = "";
  const dec = new TextDecoder();
  while (html.length < 300_000) {
    const { done, value } = await reader.read();
    if (done) break;
    html += dec.decode(value, { stream: true });
    if (/<\/head>/i.test(html)) break;
  }
  reader.cancel().catch(() => {});
  for (const re of OG_RE) {
    const m = html.match(re);
    if (m) {
      const abs = (() => { try { return new URL(m[1].replace(/&amp;/g, "&"), url).toString(); } catch { return null; } })();
      const u = cleanImageUrl(abs);
      if (u && !/(logo|placeholder|default[-_]?(image|og)|sprite)/i.test(u)) return u;
    }
  }
  return null;
}

/**
 * For leading stories with no image from any source, read og:image from one publisher article.
 * The image stays on the publisher's servers and is credited to that publisher.
 */
export async function findOgImages(errors: string[], limit = 12): Promise<number> {
  const sql = db();
  const rows = (await sql`
    select c.id,
      (select i.id from items i where i.cluster_id = c.id and i.kind = 'press' and i.url not like 'https://news.google.%'
         order by i.published_at limit 1) as item_id,
      (select i.url from items i where i.cluster_id = c.id and i.kind = 'press' and i.url not like 'https://news.google.%'
         order by i.published_at limit 1) as url
    from clusters c
    where c.relevant and c.summarized_at is not null and not c.og_checked and c.image_url is null
      and c.last_item_at > now() - interval '36 hours'
      and not exists (select 1 from items i where i.cluster_id = c.id and i.image_url is not null)
    order by c.importance desc, c.source_count desc, c.last_item_at desc
    limit ${limit}`) as { id: string; item_id: string | null; url: string | null }[];
  if (!rows.length) return 0;
  let found = 0;
  await Promise.all(
    rows.map(async (r) => {
      if (!r.url || !r.item_id) return;
      try {
        const img = await ogImage(r.url);
        if (img) {
          await sql`update items set image_url = ${img} where id = ${Number(r.item_id)} and image_url is null`;
          found++;
        }
      } catch (e) {
        if (!/abort/i.test(String(e))) errors.push(`[og] ${new URL(r.url).hostname}: ${(e as Error).message.slice(0, 80)}`);
      }
    }),
  );
  await sql`update clusters set og_checked = true where id = any(${rows.map((r) => Number(r.id))}::bigint[])`;
  return found;
}

// Stock search terms per category. Deliberately generic: a stock photo must never look like
// evidence of the specific event. Conflict / political categories get no stock photo at all.
const STOCK_QUERY: Record<string, string> = {
  "Sanctions & Banks": "bank building finance",
  "Energy & Shipping": "oil tanker ship sea",
  "Markets & Economy": "stock market trading screen",
  Diplomacy: "conference flags meeting",
  "Models & Research": "computer code abstract",
  "Products & Launches": "technology device minimal",
  "Funding & Deals": "startup office laptop",
  "Chips & Infrastructure": "semiconductor chip circuit",
  "Policy & Regulation": "government building columns",
};

/** Optional: Pexels stock photo for leading stories still without an image. Requires PEXELS_API_KEY. */
export async function findStockImages(errors: string[], limit = 8): Promise<number> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return 0;
  const sql = db();
  const rows = (await sql`
    select c.id, c.category from clusters c
    where c.relevant and c.summarized_at is not null and c.og_checked and c.image_url is null
      and c.category = any(${Object.keys(STOCK_QUERY)}::text[])
      and c.last_item_at > now() - interval '36 hours'
      and not exists (select 1 from items i where i.cluster_id = c.id and i.image_url is not null)
    order by c.importance desc, c.source_count desc limit ${limit}`) as { id: string; category: string }[];
  let n = 0;
  const cache = new Map<string, { src: { landscape: string }; photographer: string; photographer_url: string; url: string }[]>();
  for (const r of rows) {
    const q = STOCK_QUERY[r.category];
    try {
      if (!cache.has(q)) {
        const res = await fetchWithTimeout(
          `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=landscape&per_page=15`,
          { headers: { Authorization: key } },
          6000,
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        cache.set(q, ((await res.json()) as { photos: never[] }).photos ?? []);
      }
      const photos = cache.get(q)!;
      if (!photos.length) continue;
      const p = photos[Number(r.id) % photos.length]; // spread different photos across stories
      await sql`
        update clusters set image_url = ${p.src.landscape}, image_source = 'pexels', image_credit = ${p.photographer},
          image_credit_url = ${p.url}, image_illustrative = true
        where id = ${Number(r.id)}`;
      n++;
    } catch (e) {
      errors.push(`[pexels] ${(e as Error).message}`);
      break;
    }
  }
  return n;
}
