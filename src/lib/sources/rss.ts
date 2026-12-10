import { XMLParser } from "fast-xml-parser";
import { FEEDS, type FeedSource } from "../config";
import { canonicalUrl, decodeEntities, stripHtml, truncate } from "../text";
import { BROWSER_UA, cleanImageUrl, fetchWithTimeout, sleep, type ConnectorResult, type RawItem } from "./types";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  removeNSPrefix: false,
  processEntities: false, // we decode ourselves; avoids entity-expansion limits on big feeds
});

const arr = <T,>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

function text(x: unknown): string {
  if (x == null) return "";
  if (typeof x === "string" || typeof x === "number") return String(x);
  if (typeof x === "object" && "#text" in (x as Record<string, unknown>)) return String((x as Record<string, unknown>)["#text"]);
  return "";
}

function atomLink(link: unknown): string {
  const links = arr(link as Record<string, string> | Record<string, string>[]);
  const alt = links.find((l) => typeof l === "object" && (!l["@_rel"] || l["@_rel"] === "alternate"));
  if (alt && typeof alt === "object") return alt["@_href"] ?? "";
  return typeof link === "string" ? link : "";
}

function parseDate(...cands: unknown[]): Date | null {
  for (const c of cands) {
    const s = text(c).trim();
    if (!s) continue;
    const t = Date.parse(s);
    if (!Number.isNaN(t)) return new Date(t);
  }
  return null;
}

type Node = Record<string, unknown>;

/** Image from media:content / media:thumbnail / image enclosure / first <img> in the body. */
const imageFields = (f: { url: string; kind: string } | null) => ({ imageUrl: f?.url ?? null, imageKind: f?.kind ?? null });

function feedImage(it: Node): { url: string; kind: string } | null {
  const attr = (x: unknown, k: string) => (x && typeof x === "object" ? (x as Node)[k] : undefined);
  const media = [...arr(it["media:content"] as Node | Node[]), ...arr(it["media:group"] as Node | Node[]).flatMap((g) => arr(attr(g, "media:content") as Node | Node[]))];
  // Prefer the widest image rendition.
  const imgs = media
    .filter((m) => !attr(m, "@_medium") || attr(m, "@_medium") === "image" || /image/.test(String(attr(m, "@_type") ?? "")))
    .sort((a, b) => Number(attr(b, "@_width") ?? 0) - Number(attr(a, "@_width") ?? 0));
  // Priority: media:content > media:thumbnail > image enclosure > first <img> in the body.
  const cands: [unknown, string][] = [
    ...imgs.map((m): [unknown, string] => [attr(m, "@_url"), "media:content"]),
    ...arr(it["media:thumbnail"] as Node | Node[]).map((m): [unknown, string] => [attr(m, "@_url"), "media:thumbnail"]),
    ...arr(it.enclosure as Node | Node[]).filter((e) => /image/.test(String(attr(e, "@_type") ?? ""))).map((e): [unknown, string] => [attr(e, "@_url"), "enclosure"]),
    [String(text(it["content:encoded"]) || text(it.description) || text(it.content) || "").match(/<img[^>]+src=["']([^"']+)["']/i)?.[1], "content-img"],
  ];
  for (const [c, kind] of cands) {
    const u = cleanImageUrl(c);
    if (u && !/\.(gif|svg)(\?|$)/i.test(u) && !/(pixel|tracking|feedburner|1x1)/i.test(u)) return { url: u, kind };
  }
  return null;
}

export function parseFeed(xml: string, feed: FeedSource): RawItem[] {
  const doc = parser.parse(xml);
  const rssItems = arr(doc?.rss?.channel?.item ?? doc?.["rdf:RDF"]?.item);
  const atomEntries = arr(doc?.feed?.entry);
  const out: RawItem[] = [];

  for (const it of rssItems) {
    let title = stripHtml(decodeEntities(text(it.title)));
    const link = text(it.link) || text(it.guid);
    // Only absolute http(s) links: never let a feed inject javascript: or data: URLs into our pages.
    if (!title || !link || !/^https?:\/\//i.test(link.trim())) continue;
    let sourceName = feed.name;
    if (feed.connector === "gnews") {
      // Google News: "Headline - Publisher" plus <source url="...">Publisher</source>
      let pub = stripHtml(text(it.source));
      if (pub) {
        if (title.endsWith(` - ${pub}`)) title = title.slice(0, -(pub.length + 3));
        // Some publishers are listed by bare URL ("https://example.com/"): show the domain.
        if (/^https?:\/\//i.test(pub)) pub = pub.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
        sourceName = pub;
      }
    }
    const snippet = feed.connector === "gnews" ? "" : truncate(stripHtml(decodeEntities(text(it.description))), 600);
    out.push({
      uid: canonicalUrl(link),
      kind: "press",
      connector: feed.connector,
      sourceName,
      url: link.trim(),
      title,
      snippet,
      publishedAt: parseDate(it.pubDate, it["dc:date"], it.published),
      desk: feed.desk,
      ...imageFields(feed.connector === "gnews" ? null : feedImage(it)),
    });
  }

  for (const e of atomEntries) {
    const title = stripHtml(decodeEntities(text(e.title)));
    const link = atomLink(e.link);
    // Only absolute http(s) links: never let a feed inject javascript: or data: URLs into our pages.
    if (!title || !link || !/^https?:\/\//i.test(link.trim())) continue;
    out.push({
      uid: canonicalUrl(link),
      kind: "press",
      connector: feed.connector,
      sourceName: feed.name,
      url: link.trim(),
      title,
      snippet: truncate(stripHtml(decodeEntities(text(e.summary) || text(e.content))), 600),
      publishedAt: parseDate(e.published, e.updated),
      desk: feed.desk,
      ...imageFields(feedImage(e)),
    });
  }
  return out;
}

export async function fetchFeeds(feeds: FeedSource[] = FEEDS): Promise<ConnectorResult> {
  const start = Date.now();
  const res: ConnectorResult = { items: [], ok: 0, failed: 0, errors: [], ms: 0 };
  const one = async (feed: FeedSource) => {
    try {
      const r = await fetchWithTimeout(feed.url, {
        headers: { "User-Agent": BROWSER_UA, Accept: "application/rss+xml, application/xml, text/xml, */*" },
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const items = parseFeed(await r.text(), feed);
      res.items.push(...items);
      res.ok++;
    } catch (e) {
      res.failed++;
      res.errors.push(`${feed.name} (${feed.desk}): ${(e as Error).message}`);
    }
  };
  // Publisher feeds are independent hosts: fetch in parallel. Google News returns 429
  // when its search feeds arrive as a burst, so those go one at a time, ~1.5 s apart,
  // alongside the publisher fetches.
  const gnews = feeds.filter((f) => f.connector === "gnews");
  const sequentialGnews = async () => {
    for (const [i, f] of gnews.entries()) {
      if (i > 0) await sleep(1500);
      await one(f);
    }
  };
  await Promise.all([...feeds.filter((f) => f.connector !== "gnews").map(one), sequentialGnews()]);
  res.ms = Date.now() - start;
  return res;
}
