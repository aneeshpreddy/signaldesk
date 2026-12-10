import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// First-party analytics sink. The client batches events and flushes them with
// navigator.sendBeacon on visibilitychange/pagehide plus a heartbeat.

const TYPES = new Set(["pageview", "dwell", "open_story", "expand_sources", "outbound", "search", "filter", "scroll"]);
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|vercel-screenshot|facebookexternalhit|curl|wget/i;

function device(ua: string) {
  if (/ipad|tablet/i.test(ua)) return "tablet";
  if (/mobi|android|iphone/i.test(ua)) return "mobile";
  return "desktop";
}

const s = (x: unknown, n: number) => (typeof x === "string" && x ? x.slice(0, n) : null);
const i = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x) : null);

interface In {
  t: string; path?: string; story?: number; url?: string; kind?: string; ms?: number; pct?: number; q?: string;
  ref?: string; meta?: Record<string, unknown>;
}

export async function POST(req: Request) {
  const ua = req.headers.get("user-agent") ?? "";
  if (BOT.test(ua)) return new NextResponse(null, { status: 204 });
  let body: { v?: string; s?: string; n?: boolean; e?: In[] };
  try {
    body = JSON.parse(await req.text());
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const visitor = s(body.v, 64);
  const session = s(body.s, 64);
  const events = Array.isArray(body.e) ? body.e.slice(0, 50).filter((e) => e && TYPES.has(e.t)) : [];
  if (!visitor || !session || !events.length) return new NextResponse(null, { status: 204 });

  const dev = device(ua);
  const country = req.headers.get("x-vercel-ip-country");
  const rows = events.map((e) => ({
    visitor_id: visitor,
    session_id: session,
    type: e.t,
    path: s(e.path, 300),
    story_id: i(e.story),
    target_url: s(e.url, 1000),
    target_kind: s(e.kind, 20),
    // Clamp dwell deltas: one flush can never legitimately exceed ~1 minute of visible time.
    value_ms: e.t === "dwell" ? Math.min(Math.max(i(e.ms) ?? 0, 0), 65_000) : i(e.ms),
    scroll_pct: i(e.pct),
    query: s(e.q, 200),
    referrer: s(e.ref, 300),
    device: dev,
    country,
    is_new: body.n === true,
    // Small, flat client metadata only; anything larger is dropped rather than stored.
    meta: e.meta && typeof e.meta === "object" && JSON.stringify(e.meta).length <= 1000 ? e.meta : null,
  }));

  await db().query(
    `insert into events (visitor_id, session_id, type, path, story_id, target_url, target_kind, value_ms, scroll_pct,
       query, referrer, device, country, is_new, meta)
     select visitor_id, session_id, type, path, story_id, target_url, target_kind, value_ms, scroll_pct,
       query, referrer, device, country, is_new, meta
     from jsonb_to_recordset($1::jsonb) as r(visitor_id text, session_id text, type text, path text, story_id bigint,
       target_url text, target_kind text, value_ms int, scroll_pct int, query text, referrer text, device text,
       country text, is_new boolean, meta jsonb)`,
    [JSON.stringify(rows)],
  );
  return new NextResponse(null, { status: 204 });
}
