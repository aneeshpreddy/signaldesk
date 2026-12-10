import { X_HANDLES, type Desk } from "../config";
import { kvGet, kvSet } from "../kv";
import { decodeEntities, truncate } from "../text";
import { cleanImageUrl, fetchWithTimeout, sleep, type ConnectorResult, type RawItem } from "./types";

// X ingestion without the official paid API.
// Primary: TwitterAPI.io advanced search, one grouped `from:` query per desk with
// `since_time` = last successful poll, so each cycle only pays for new tweets.
// Reposts and replies are dropped. If no key is configured we try X's public
// syndication endpoint as a best-effort fallback (often rate-limited).

const API = "https://api.twitterapi.io/twitter/tweet/advanced_search";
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

async function searchDesk(desk: Desk, key: string, res: ConnectorResult, first: { v: boolean }) {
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
    const url = `${API}?queryType=Latest&query=${encodeURIComponent(query)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const r = await fetchWithTimeout(url, { headers: { "X-API-Key": key } }, 20000);
    if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 120)}`);
    const data = (await r.json()) as { tweets?: ApiTweet[]; has_next_page?: boolean; next_cursor?: string };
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
  const key = process.env.TWITTERAPI_IO_KEY;

  if (key) {
    const first = { v: true };
    for (const desk of Object.keys(X_HANDLES) as Desk[]) {
      try {
        await searchDesk(desk, key, res, first);
        res.ok++;
      } catch (e) {
        res.failed++;
        res.errors.push(`twitterapi.io ${desk}: ${(e as Error).message}`);
      }
    }
    res.note = "twitterapi.io";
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
    res.note = "syndication fallback (no TWITTERAPI_IO_KEY)";
  }
  res.ms = Date.now() - start;
  return res;
}
