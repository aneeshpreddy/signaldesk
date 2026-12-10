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
