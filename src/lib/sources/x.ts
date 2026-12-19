import { X_HANDLES, type Desk } from "../config";
import { kvGet, kvSet } from "../kv";
import { decodeEntities, truncate } from "../text";
import { cleanImageUrl, fetchWithTimeout, sleep, type ConnectorResult, type RawItem } from "./types";

// X ingestion without the official paid API.
// Primary: paid advanced search, one grouped `from:` query per desk with
// `since_time` based on the last successful poll. The overlap may return duplicates.
// Reposts and replies are dropped. If no key is configured we try X's public
// syndication endpoint as a best-effort fallback (often rate-limited).

export function xSearchSource(env: Record<string, string | undefined>) {
  const key = env.BLIPBIRD_API_KEY?.trim();
  if (key) return { provider: "blipbird" as const, key };
  const legacy = env.TWITTERAPI_IO_KEY?.trim();
  return legacy ? { provider: "twitterapi.io" as const, key: legacy } : null;
}

type SearchSource = NonNullable<ReturnType<typeof xSearchSource>>;

const MAX_PAGES_PER_DESK = 3;
const FREE_TIER_GAP_MS = 5200; // starter credits allow ~1 request / 5 s

interface ApiTweet {
  id: string;
  url?: string;
  text: string;
  createdAt: string;
  isReply?: boolean;
  author?: { userName?: string; name?: string };
  retweeted_tweet?: unknown;
  extendedEntities?: { media?: { type?: string; media_url_https?: string }[] };
  entities?: { urls?: { expanded_url?: string }[] };
}

/** First outbound article link in a tweet (not another tweet, not a bare domain). */
function articleLink(t: ApiTweet): string | null {
  for (const u of t.entities?.urls ?? []) {
    const v = u.expanded_url;
    if (!v || !/^https?:\/\//.test(v)) continue;
    try {
      const url = new URL(v);
      if (/(^|\.)(x|twitter)\.com$|^t\.co$/.test(url.hostname) || url.pathname.length < 2) continue;
      return v;
    } catch { /* ignore */ }
  }
  return null;
}

function cleanTweetText(t: string) {
  return decodeEntities(t)
    .replace(/https?:\/\/t\.co\/\w+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function toItem(t: ApiTweet, desk: Desk): RawItem | null {
  if (t.retweeted_tweet || /^RT @/.test(t.text)) return null;
  const handle = t.author?.userName ?? "unknown";
  const text = cleanTweetText(t.text);
  if (text.length < 25) return null; // drop "🧵👇" style noise
  return {
    uid: `x:${t.id}`,
    kind: "x",
    connector: "x",
    sourceName: `@${handle}`,
    url: t.url || `https://x.com/${handle}/status/${t.id}`,
    title: truncate(text, 180),
    snippet: truncate(text, 600),
    publishedAt: new Date(t.createdAt),
    desk,
    imageUrl: cleanImageUrl(t.extendedEntities?.media?.find((m) => m.type === "photo")?.media_url_https),
    imageKind: t.extendedEntities?.media?.some((m) => m.type === "photo") ? "x-photo" : null,
    linkUrl: articleLink(t),
  };
}

export async function xSearchPage(source: SearchSource, query: string, cursor: string) {
  const host = source.provider === "blipbird" ? "api.blipbird.com" : "api.twitterapi.io";
  const params = new URLSearchParams({ queryType: "Latest", query });
  if (cursor) params.set("cursor", cursor);
  const r = await fetchWithTimeout(`https://${host}/twitter/tweet/advanced_search?${params}`, {
    headers: { "X-API-Key": source.key },
    redirect: "error",
  }, 20000);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = (await r.json()) as { status?: string; tweets?: ApiTweet[]; has_next_page?: boolean; next_cursor?: string };
  if (data?.status === "error" || !Array.isArray(data?.tweets)) throw new Error("Invalid X search response");
  if (data.has_next_page && (!data.next_cursor || data.next_cursor === cursor)) {
    throw new Error("Invalid X search cursor");
  }
  return data;
}

async function searchDesk(desk: Desk, source: SearchSource, res: ConnectorResult, first: { v: boolean }) {
  const stateKey = `x_since_${desk}`;
  const prev = await kvGet<number>(stateKey);
  const since = prev ?? Math.floor(Date.now() / 1000) - 6 * 3600; // first run: last 6h
  const pollStartedAt = Math.floor(Date.now() / 1000);
  const from = X_HANDLES[desk].map((h) => `from:${h}`).join(" OR ");
  const query = `(${from}) since_time:${since} -filter:replies`;

  let cursor = "";
  for (let page = 0; page < MAX_PAGES_PER_DESK; page++) {
    if (!first.v) await sleep(FREE_TIER_GAP_MS);
    first.v = false;
    const data = await xSearchPage(source, query, cursor);
    for (const t of data.tweets ?? []) {
      const it = toItem(t, desk);
      if (it) res.items.push(it);
    }
    if (!data.has_next_page || !data.next_cursor) break;
    cursor = data.next_cursor;
  }
  // Overlap by 2 minutes so tweets indexed late are not missed; uid dedupe absorbs repeats.
  await kvSet(stateKey, pollStartedAt - 120);
}

// --- Fallback: public syndication timeline (no key, fragile) ---
async function syndication(handle: string, desk: Desk): Promise<RawItem[]> {
  const r = await fetchWithTimeout(
    `https://syndication.twitter.com/srv/timeline-profile/screen-name/${handle}`,
    { headers: { "User-Agent": "Mozilla/5.0" } },
  );
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const html = await r.text();
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("no data");
  const data = JSON.parse(m[1]);
  const entries = data?.props?.pageProps?.timeline?.entries ?? [];
  const out: RawItem[] = [];
  for (const e of entries) {
    const t = e?.content?.tweet;
    if (!t) continue;
    const it = toItem(
      {
        id: t.id_str,
        text: t.full_text ?? t.text ?? "",
        createdAt: t.created_at,
        author: { userName: t.user?.screen_name },
        retweeted_tweet: t.retweeted_status,
      },
      desk,
    );
    if (it) out.push(it);
  }
  return out;
}

export async function fetchX(): Promise<ConnectorResult> {
  const start = Date.now();
  const res: ConnectorResult = { items: [], ok: 0, failed: 0, errors: [], ms: 0 };
  const source = xSearchSource(process.env);

  if (source) {
    const first = { v: true };
    for (const desk of Object.keys(X_HANDLES) as Desk[]) {
      try {
        await searchDesk(desk, source, res, first);
        res.ok++;
      } catch (e) {
        res.failed++;
        res.errors.push(`${source.provider} ${desk}: ${(e as Error).message}`);
      }
    }
    res.note = source.provider;
  } else {
    // Rotate through a few handles per run to stay under the syndication rate limit.
    const all = (Object.entries(X_HANDLES) as [Desk, string[]][]).flatMap(([d, hs]) => hs.map((h) => [d, h] as const));
    const offset = Math.floor(Date.now() / (15 * 60 * 1000)) % all.length;
    const picks = [0, 1, 2].map((i) => all[(offset + i) % all.length]);
    for (const [desk, h] of picks) {
      try {
        res.items.push(...(await syndication(h, desk)));
        res.ok++;
      } catch (e) {
        res.failed++;
        res.errors.push(`syndication @${h}: ${(e as Error).message}`);
      }
    }
    res.note = "syndication fallback (no paid X key)";
  }
  res.ms = Date.now() - start;
  return res;
}
