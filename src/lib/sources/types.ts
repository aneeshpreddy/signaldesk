import type { Desk } from "../config";

export interface RawItem {
  uid: string;
  kind: "press" | "x" | "bluesky";
  connector: "rss" | "gnews" | "x" | "bluesky";
  sourceName: string;
  url: string;
  title: string;
  snippet: string;
  publishedAt: Date | null;
  desk: Desk;
  /** Publisher-supplied image (feed media, Bluesky link card, X photo). Never fetched or rehosted by us. */
  imageUrl?: string | null;
}

/** Accept only absolute http(s) image URLs; upgrade known low-res CDN variants. */
export function cleanImageUrl(u: unknown): string | null {
  if (typeof u !== "string") return null;
  let s = u.trim().replace(/&amp;/g, "&");
  if (s.startsWith("//")) s = `https:${s}`;
  if (!/^https?:\/\//i.test(s) || s.length > 1000) return null;
  // BBC ichef serves 240px in feeds; the same path serves wider renditions.
  s = s.replace(/(ichef\.bbci\.co\.uk\/(?:ace\/)?(?:standard|news)\/)\d+\//, "$1976/");
  return s.replace(/^http:\/\//i, "https://");
}

export interface ConnectorResult {
  items: RawItem[];
  ok: number;      // sub-requests that succeeded
  failed: number;  // sub-requests that failed
  errors: string[];
  ms: number;
  note?: string;
}

export const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36 SignalDeskBot/1.0";

export async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
  } finally {
    clearTimeout(t);
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
