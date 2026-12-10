import { db } from "../db";

// Licensed fallback photographs per desk, used only when a story has no valid publisher image.
// Pexels (PEXELS_API_KEY) and/or Unsplash (UNSPLASH_ACCESS_KEY). Both are hotlinked from the
// provider's CDN as their terms require, credited to the photographer, and always labelled
// "Illustrative" on the site. Searches are deliberately generic: a stock photo must never look
// like evidence of a specific event. Conflict and security stories never get a stock photo.
// Without either key, stories fall back to SignalDesk's own desk artwork (CategoryArt).

export const FALLBACK_DESKS = ["geopolitics", "markets", "economy", "technology", "business", "india", "science"] as const;
export type FallbackDesk = (typeof FALLBACK_DESKS)[number];

const QUERIES: Record<FallbackDesk, string[]> = {
  geopolitics: ["world map globe", "flags international conference"],
  markets: ["stock market trading screen", "financial chart monitor"],
  economy: ["shipping containers port", "currency banknotes"],
  technology: ["data center servers", "circuit board macro"],
  business: ["office skyscrapers city", "business district glass building"],
  india: ["Mumbai skyline", "New Delhi architecture"],
  science: ["laboratory research", "solar panels wind turbines"],
};

/** Categories that never get an illustrative stock photo (it could be read as showing the event). */
export const NO_STOCK_CATEGORY = /conflict|security|war|iran|iraq|attack|military/i;

const UTM = "utm_source=signaldesk&utm_medium=referral";
const POOL_MAX_AGE_DAYS = 7;

export function fallbackProviders(): { pexels: boolean; unsplash: boolean } {
  return { pexels: !!process.env.PEXELS_API_KEY, unsplash: !!process.env.UNSPLASH_ACCESS_KEY };
}

async function getJson(url: string, headers: Record<string, string>) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 8000);
  try {
    const r = await fetch(url, { headers, signal: ac.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 100)}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

type PoolRow = { provider: string; photo_id: string; desk: string; url: string; width: number | null; height: number | null; alt: string | null; credit: string; credit_url: string; download_location: string | null };

/** Refill the per-desk pools when they are missing or older than a week. Cheap: ≤ 14 API calls per provider per week. */
export async function refreshFallbackPool(errors: string[], force = false): Promise<number> {
  const { pexels, unsplash } = fallbackProviders();
  if (!pexels && !unsplash) return 0;
  const sql = db();
  const fresh = (await sql`
    select provider, count(*)::int n from fallback_images
    where fetched_at > now() - make_interval(days => ${POOL_MAX_AGE_DAYS}) group by 1`) as { provider: string; n: number }[];
  const have = new Set(fresh.filter((r) => r.n > 20).map((r) => r.provider));
  const rows: PoolRow[] = [];
  for (const desk of FALLBACK_DESKS) {
    for (const q of QUERIES[desk]) {
      if (pexels && (force || !have.has("pexels"))) {
        try {
          const j = await getJson(
            `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=landscape&per_page=12`,
            { Authorization: process.env.PEXELS_API_KEY! },
          );
          for (const p of j.photos ?? []) {
            rows.push({
              provider: "pexels", photo_id: String(p.id), desk, url: p.src?.large2x ?? p.src?.large, width: p.width, height: p.height,
              alt: p.alt || null, credit: p.photographer, credit_url: p.url, download_location: null,
            });
          }
        } catch (e) {
          errors.push(`[pexels] ${(e as Error).message}`);
        }
      }
      if (unsplash && (force || !have.has("unsplash"))) {
        try {
          const j = await getJson(
            `https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&orientation=landscape&content_filter=high&per_page=12`,
            { Authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}`, "Accept-Version": "v1" },
          );
          for (const p of j.results ?? []) {
            rows.push({
              provider: "unsplash", photo_id: String(p.id), desk, url: p.urls?.regular, width: p.width, height: p.height,
              alt: p.alt_description || null, credit: p.user?.name ?? "Unsplash photographer",
              credit_url: `${p.user?.links?.html ?? "https://unsplash.com"}?${UTM}`, download_location: p.links?.download_location ?? null,
            });
          }
        } catch (e) {
          errors.push(`[unsplash] ${(e as Error).message}`);
        }
      }
    }
  }
  const valid = rows.filter((r) => r.url && r.credit && r.credit_url);
  if (!valid.length) return 0;
  await sql.query(
    `insert into fallback_images (provider, photo_id, desk, url, width, height, alt, credit, credit_url, download_location)
     select * from jsonb_to_recordset($1::jsonb) as r(provider text, photo_id text, desk text, url text, width int, height int,
       alt text, credit text, credit_url text, download_location text)
     on conflict (provider, photo_id, desk) do update set url = excluded.url, fetched_at = now()`,
    [JSON.stringify(valid)],
  );
  return valid.length;
}

/**
 * Least-used pool photo for the desk (ties broken by story id), so neighbouring stories don't share
 * a photo. Returns null when no pool exists or the category must not get a stock photo.
 */
export async function pickFallback(desk: string, category: string | null, storyId: number): Promise<PoolRow | null> {
  if (category && NO_STOCK_CATEGORY.test(category)) return null;
  if (!(FALLBACK_DESKS as readonly string[]).includes(desk)) return null;
  const { pexels, unsplash } = fallbackProviders();
  if (!pexels && !unsplash) return null;
  const sql = db();
  const rows = (await sql`
    select f.*, (select count(*) from clusters c where c.image_url = f.url and c.last_item_at > now() - interval '7 days')::int uses
    from fallback_images f
    where f.desk = ${desk} and f.provider = any(${[pexels && "pexels", unsplash && "unsplash"].filter(Boolean) as string[]}::text[])
    order by uses, md5(f.photo_id || ${String(storyId)}) limit 1`) as (PoolRow & { uses: number })[];
  const p = rows[0];
  if (!p) return null;
  // Unsplash API guidelines: trigger the download endpoint when a photo is used.
  if (p.provider === "unsplash" && p.download_location) {
    fetch(p.download_location, { headers: { Authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}` } }).catch(() => {});
  }
  return p;
}
