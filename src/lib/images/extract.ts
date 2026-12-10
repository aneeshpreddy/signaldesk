import { cleanImageUrl, decodeAttr } from "../sources/types";
import { isPublicHttpUrl, PROBE_UA } from "./probe";

// Read an article page's own image metadata: og:image, twitter:image, JSON-LD NewsArticle.image and
// <link rel="image_src">. This is the metadata publishers add precisely so that links to their
// articles can be shown with a preview image. robots.txt is honoured for every page we read.

export interface PageImage {
  url: string;
  original: string;
  source: "og" | "twitter" | "jsonld" | "link";
  width?: number;
  height?: number;
  alt?: string;
}

export interface PageResult {
  ok: boolean;
  images: PageImage[];
  error?: string;
  transient?: boolean;
  blockedByRobots?: boolean;
}

// ---------------------------------------------------------------------------------------- robots.txt

type Rule = { allow: boolean; path: string };
const robotsCache = new Map<string, Promise<Rule[] | "unreachable">>();

function parseRobots(txt: string): Rule[] {
  // Group rules by user-agent; use our own group if present, else the "*" group.
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let cur: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (key === "allow" || key === "disallow") && (val || key === "allow")) {
        cur.rules.push({ allow: key === "allow", path: val });
      }
    }
  }
  const ours = groups.filter((g) => g.agents.some((a) => a !== "*" && "signaldeskbot".includes(a)));
  const pick = ours.length ? ours : groups.filter((g) => g.agents.includes("*"));
  return pick.flatMap((g) => g.rules);
}

function ruleMatches(path: string, pattern: string): boolean {
  const re = new RegExp(
    "^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"),
  );
  return re.test(path);
}

/** Longest matching rule wins; Allow wins ties (RFC 9309). Exported for tests. */
export function robotsAllows(rules: Rule[], pathAndQuery: string): boolean {
  let best: Rule | null = null;
  for (const r of rules) {
    if (!r.path) continue;
    if (!ruleMatches(pathAndQuery, r.path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}
export { parseRobots };

async function robotsFor(origin: string): Promise<Rule[] | "unreachable"> {
  let p = robotsCache.get(origin);
  if (!p) {
    p = (async () => {
      try {
        const ac = new AbortController();
        const t = setTimeout(() => ac.abort(), 4000);
        const r = await fetch(`${origin}/robots.txt`, { signal: ac.signal, headers: { "User-Agent": PROBE_UA } });
        clearTimeout(t);
        if (r.status >= 500) return "unreachable";
        if (!r.ok) return []; // no robots.txt: everything allowed
        return parseRobots((await r.text()).slice(0, 500_000));
      } catch {
        return "unreachable";
      }
    })();
    robotsCache.set(origin, p);
  }
  return p;
}

// ---------------------------------------------------------------------------------------- page

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = decodeAttr(m[3] ?? m[4] ?? "");
  return out;
}

/** Pull image metadata out of HTML. Exported for tests. */
export function imagesFromHtml(html: string, pageUrl: string): PageImage[] {
  const meta = new Map<string, string[]>();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property ?? a.name ?? a.itemprop ?? "").toLowerCase();
    if (key && a.content) meta.set(key, [...(meta.get(key) ?? []), a.content]);
  }
  const first = (k: string) => meta.get(k)?.[0];
  const num = (k: string) => { const v = Number(first(k)); return Number.isFinite(v) && v > 0 ? v : undefined; };
  const abs = (u: string | undefined) => { if (!u) return null; try { return new URL(u, pageUrl).toString(); } catch { return null; } };
  const out: PageImage[] = [];
  const push = (raw: string | undefined, source: PageImage["source"], extra: Partial<PageImage> = {}) => {
    const a = abs(raw);
    const url = cleanImageUrl(a);
    if (url && !out.some((o) => o.url === url)) out.push({ url, original: raw!, source, ...extra });
  };
  push(first("og:image:secure_url") ?? first("og:image") ?? first("og:image:url"), "og", {
    width: num("og:image:width"), height: num("og:image:height"), alt: first("og:image:alt"),
  });
  push(first("twitter:image") ?? first("twitter:image:src"), "twitter", { alt: first("twitter:image:alt") });
  // JSON-LD (NewsArticle / Article / ReportageNewsArticle ...): image may be a string, object or array.
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim());
      const nodes: unknown[] = Array.isArray(data) ? data : data?.["@graph"] ?? [data];
      for (const n of nodes) {
        const o = n as Record<string, unknown>;
        const type = String(o?.["@type"] ?? "");
        if (!/Article|NewsArticle|BlogPosting|Report/i.test(type)) continue;
        const imgs = Array.isArray(o.image) ? o.image : o.image ? [o.image] : [];
        for (const im of imgs.slice(0, 3)) {
          if (typeof im === "string") push(im, "jsonld");
          else if (im && typeof im === "object") {
            const io = im as Record<string, unknown>;
            push(String(io.url ?? io.contentUrl ?? ""), "jsonld", {
              width: Number(io.width) || undefined, height: Number(io.height) || undefined,
              alt: typeof io.caption === "string" ? io.caption : undefined,
            });
          }
        }
      }
    } catch { /* malformed JSON-LD is common; ignore */ }
  }
  const link = html.match(/<link\b[^>]*rel=["']image_src["'][^>]*>/i);
  if (link) push(attrs(link[0]).href, "link");
  return out;
}

export async function pageImages(pageUrl: string, timeoutMs = 8000): Promise<PageResult> {
  let u: URL;
  try { u = new URL(pageUrl); } catch { return { ok: false, images: [], error: "bad url" }; }
  if (!isPublicHttpUrl(pageUrl)) return { ok: false, images: [], error: "not a public URL" };
  if (/\.(pdf|jpe?g|png|gif|webp|mp4|zip)$/i.test(u.pathname)) return { ok: false, images: [], error: "not an article page" };
  const robots = await robotsFor(u.origin);
  if (robots === "unreachable") return { ok: false, images: [], error: "robots.txt unreachable", transient: true };
  if (!robotsAllows(robots, u.pathname + u.search)) return { ok: false, images: [], error: "disallowed by robots.txt", blockedByRobots: true };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(pageUrl, {
      signal: ac.signal,
      redirect: "follow",
      headers: { "User-Agent": PROBE_UA, Accept: "text/html,application/xhtml+xml" },
    });
    if (!r.ok) {
      r.body?.cancel().catch(() => {});
      return { ok: false, images: [], error: `HTTP ${r.status}`, transient: r.status === 429 || r.status >= 500 };
    }
    if (!/html/i.test(r.headers.get("content-type") ?? "")) {
      r.body?.cancel().catch(() => {});
      return { ok: false, images: [], error: "not html" };
    }
    // The <head> carries og/twitter tags and usually JSON-LD; cap what we read.
    const reader = r.body!.getReader();
    const dec = new TextDecoder();
    let html = "";
    while (html.length < 400_000) {
      const { done, value } = await reader.read();
      if (done) break;
      html += dec.decode(value, { stream: true });
      if (/<\/head>/i.test(html)) break;
    }
    reader.cancel().catch(() => {});
    return { ok: true, images: imagesFromHtml(html, r.url || pageUrl) };
  } catch (e) {
    return { ok: false, images: [], error: (e as Error).name === "AbortError" ? "timeout" : (e as Error).message.slice(0, 80), transient: true };
  } finally {
    clearTimeout(timer);
  }
}
