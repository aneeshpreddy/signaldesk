// Central market-data service. The only code that talks to market-data providers.
//
//   providers ──refreshMarkets()──▶ market_quotes / market_series (Postgres)
//                                          │
//   pages, ticker, /api/market ◀──getMarketSnapshot() (60 s in-process memo)
//
// Refreshes run from the ingest pipeline (every 15 min) and, when a read finds the data stale, in
// the background after the response is sent. A provider failure never blanks a value: the last good
// value is kept with its original timestamp and the error is recorded. Instruments without a
// verified, redistributable source are reported as DATA UNAVAILABLE and have no stored value.
// Credential-gated adapters (Twelve Data) report SOURCE NOT CONFIGURED until their keys and the
// operator's display-licence confirmation are set. Provider health (last attempt, last success,
// errors, rate limits, backoff) is recorded in market_providers for the admin dashboard.

import { after } from "next/server";
import { db, hasDb } from "../db";
import { INSTRUMENTS, PROVIDERS, type Instrument, type MarketGroup, type ProviderId } from "./instruments";

export type MarketStatus =
  | "LIVE"
  | "DELAYED"
  | "END OF DAY"
  | "MARKET CLOSED"
  | "STALE"
  | "SOURCE NOT CONFIGURED"
  | "API ERROR"
  | "DATA UNAVAILABLE";

export interface Quote {
  id: string;
  name: string;
  short: string;
  group: MarketGroup;
  unit: string;
  unitShort: string;
  digits: number;
  isYield: boolean;
  benchmark: string;
  value: number | null;
  change: number | null;
  changePct: number | null;
  /** What the change is measured against. */
  changeBasis: string | null;
  prevClose: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  /** ISO time the value refers to (the source's timestamp). Daily series: the observation date. */
  asOf: string | null;
  /** ISO time SignalDesk retrieved it (never used as the quote time). */
  retrievedAt: string | null;
  cadence: "realtime" | "intraday" | "daily" | null;
  /** The provider supplying this value; null when no source is active. */
  provider: { id: ProviderId; name: string; url: string } | null;
  /** Exchange / venue, where the provider reports one. */
  exchange: string | null;
  status: MarketStatus;
  statusNote: string;
  unavailable?: string;
  /** What is missing for a credential-gated source (SOURCE NOT CONFIGURED). */
  requirement?: string;
  error?: string;
}

export interface MarketSnapshot {
  quotes: Quote[];
  /** Most recent successful provider fetch. */
  fetchedAt: string | null;
}

const UA = "SignalDesk/1.0 (+https://signaldesk-beryl-seven.vercel.app; news site market panel)";
const HISTORY_DAYS = 400;

/** An adapter runs only when every credential it needs is present (and, for paid display data, confirmed licensed). */
export function providerConfigured(pid: ProviderId): boolean {
  const env = PROVIDERS[pid].env ?? [];
  if (!env.every((k) => (process.env[k] ?? "").trim() !== "")) return false;
  if (pid === "twelvedata" && process.env.TWELVE_DATA_DISPLAY_LICENSED !== "true") return false;
  return true;
}

/** Missing configuration for a provider, without revealing any values. */
export function providerMissing(pid: ProviderId): string[] {
  const miss = (PROVIDERS[pid].env ?? []).filter((k) => !(process.env[k] ?? "").trim());
  if (pid === "twelvedata" && process.env.TWELVE_DATA_DISPLAY_LICENSED && process.env.TWELVE_DATA_DISPLAY_LICENSED !== "true")
    miss.push("TWELVE_DATA_DISPLAY_LICENSED must be exactly \"true\"");
  return miss;
}

class ProviderError extends Error {
  constructor(message: string, public kind: "error" | "rate_limited" | "auth" | "plan" = "error", public transient = false) {
    super(message);
  }
}

// ---------------------------------------------------------------- providers

interface Fetched {
  quotes: { id: string; value: number; prev: number | null; open?: number | null; high?: number | null; low?: number | null; asOf: string; marketOpen?: boolean | null }[];
  series: { id: string; d: string; value: number }[];
  /** Instruments the provider could not supply while others succeeded. */
  partialErrors?: string[];
}

/** GET with a timeout and one retry on a transient failure (timeout, network error, 5xx). */
async function get(url: string, ms = 12_000): Promise<Response> {
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json,text/csv" }, signal: AbortSignal.timeout(ms), cache: "no-store" });
      if (r.ok) return r;
      // Keep the provider's own explanation (keys redacted) so the admin page shows the real cause.
      const body = (await r.text().catch(() => "")).replace(/apikey=[^&\s"]+/gi, "apikey=***").replace(/\s+/g, " ").slice(0, 160);
      const detail = body ? ` — ${body}` : "";
      if (r.status === 429) throw new ProviderError(`${host} HTTP 429 (rate limited)${detail}`, "rate_limited");
      if (r.status === 401 || r.status === 403) throw new ProviderError(`${host} HTTP ${r.status} (credentials or plan rejected)${detail}`, "auth");
      throw new ProviderError(`${host} HTTP ${r.status}${detail}`, "error", r.status >= 500);
    } catch (e) {
      const pe = e instanceof ProviderError ? e : new ProviderError(`${host} ${(e as Error).name === "TimeoutError" ? "timeout" : (e as Error).message}`, "error", true);
      if (pe.transient && attempt === 0) {
        await new Promise((res) => setTimeout(res, 1500));
        continue;
      }
      throw pe;
    }
  }
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => isoDay(new Date(Date.now() - n * 86400_000));

/** Turn a dated series into a quote: last observation vs the one before. */
function fromSeries(id: string, pts: { d: string; value: number }[], asOfTime = "T00:00:00Z"): Fetched["quotes"][number] | null {
  if (!pts.length) return null;
  const last = pts[pts.length - 1];
  const prev = pts.length > 1 ? pts[pts.length - 2].value : null;
  return { id, value: last.value, prev, asOf: `${last.d}${asOfTime}` };
}

async function fetchFred(list: Instrument[]): Promise<Fetched> {
  const out: Fetched = { quotes: [], series: [] };
  const errors: string[] = [];
  await Promise.all(
    list.map(async (inst) => {
      try {
        const csv = await (await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${inst.series}&cosd=${daysAgo(HISTORY_DAYS)}`)).text();
        const pts = csv
          .trim()
          .split("\n")
          .slice(1)
          .map((l) => l.split(","))
          // Missing observations are "." (or empty): skipped, never treated as zero.
          .filter(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && v !== "." && v !== "" && Number.isFinite(Number(v)))
          .map(([d, v]) => ({ d, value: Number(v) }));
        const q = fromSeries(inst.id, pts);
        if (!q) throw new Error(`no observations for ${inst.series}`);
        out.quotes.push(q);
        out.series.push(...pts.map((p) => ({ id: inst.id, ...p })));
      } catch (e) {
        errors.push(`${inst.id}: ${(e as Error).message}`);
      }
    }),
  );
  if (errors.length && !out.quotes.length) throw new Error(errors.join("; "));
  return out;
}

async function fetchEcb(list: Instrument[]): Promise<Fetched> {
  const j = (await (await get(`https://api.frankfurter.dev/v1/${daysAgo(HISTORY_DAYS)}..?base=USD&symbols=INR,EUR,GBP,JPY`)).json()) as {
    rates: Record<string, Record<string, number>>;
  };
  const dates = Object.keys(j.rates ?? {}).sort();
  if (!dates.length) throw new Error("ECB: empty response");
  // base=USD gives "units per US dollar"; EUR and GBP are quoted the market way round (USD per unit).
  const conv = (cur: string, r: Record<string, number>) => {
    const v = r[cur];
    if (!Number.isFinite(v) || v <= 0) return NaN;
    return cur === "EUR" || cur === "GBP" ? 1 / v : v;
  };
  const out: Fetched = { quotes: [], series: [] };
  for (const inst of list) {
    const pts = dates.map((d) => ({ d, value: conv(inst.series!, j.rates[d]) })).filter((p) => Number.isFinite(p.value));
    // ECB fixings are published at about 16:00 CET (15:00 UTC).
    const q = fromSeries(inst.id, pts, "T15:00:00Z");
    if (q) {
      out.quotes.push(q);
      out.series.push(...pts.map((p) => ({ id: inst.id, ...p })));
    }
  }
  return out;
}

async function fetchCoinbase(list: Instrument[]): Promise<Fetched> {
  const out: Fetched = { quotes: [], series: [] };
  await Promise.all(
    list.map(async (inst) => {
      const base = `https://api.exchange.coinbase.com/products/${inst.series}`;
      const [t, s, c] = await Promise.all([
        get(`${base}/ticker`).then((r) => r.json() as Promise<{ price: string; time: string }>),
        get(`${base}/stats`).then((r) => r.json() as Promise<{ open: string; high: string; low: string }>),
        get(`${base}/candles?granularity=86400`).then((r) => r.json() as Promise<number[][]>),
      ]);
      const price = Number(t.price);
      if (!Number.isFinite(price) || !t.time) throw new Error(`${inst.series}: bad ticker`);
      const num = (x: string) => (Number.isFinite(Number(x)) ? Number(x) : null);
      out.quotes.push({ id: inst.id, value: price, prev: num(s.open), open: num(s.open), high: num(s.high), low: num(s.low), asOf: new Date(t.time).toISOString() });
      // Daily candles [time, low, high, open, close, volume]; today's candle is incomplete, so skip it.
      const today = isoDay(new Date());
      for (const k of Array.isArray(c) ? c : []) {
        const d = isoDay(new Date(k[0] * 1000));
        if (d !== today && Number.isFinite(k[4])) out.series.push({ id: inst.id, d, value: k[4] });
      }
    }),
  );
  return out;
}

/**
 * gold-api.com: international spot in US$ per troy ounce, with the provider's own update time.
 * The free endpoint has no previous close, so SignalDesk records the last value it saw on each
 * UTC day (market_series) and measures change against the previous recorded day, labelled so.
 */
async function fetchGoldApi(list: Instrument[]): Promise<Fetched> {
  const out: Fetched = { quotes: [], series: [] };
  const sql = db();
  for (const inst of list) {
    const j = (await (await get(`https://api.gold-api.com/price/${inst.series}`)).json()) as { price?: number; updatedAt?: string; symbol?: string; currency?: string };
    if (j.symbol !== inst.series || j.currency !== "USD") throw new ProviderError(`gold-api: unexpected response for ${inst.series}`);
    if (!Number.isFinite(j.price) || !(j.price! > 0) || !j.updatedAt || Number.isNaN(Date.parse(j.updatedAt))) throw new ProviderError(`gold-api: no price for ${inst.series}`);
    const asOf = new Date(j.updatedAt).toISOString();
    const day = asOf.slice(0, 10);
    const prev = (await sql`
      select value from market_series where instrument = ${inst.id} and d < ${day}::date order by d desc limit 1`) as { value: number }[];
    out.quotes.push({ id: inst.id, value: j.price!, prev: prev[0] ? Number(prev[0].value) : null, asOf });
    out.series.push({ id: inst.id, d: day, value: j.price! });
  }
  return out;
}

interface TdQuote {
  symbol?: string; exchange?: string; datetime?: string; timestamp?: number; last_quote_at?: number;
  open?: string; high?: string; low?: string; close?: string; previous_close?: string; is_market_open?: boolean;
  code?: number; message?: string; status?: string;
}

/** Twelve Data /quote (batched) + /time_series for history. Only runs when configured and licensed. */
async function fetchTwelveData(list: Instrument[]): Promise<Fetched> {
  const key = process.env.TWELVE_DATA_API_KEY!;
  const out: Fetched = { quotes: [], series: [] };
  const syms = list.map((i) => i.series!).join(",");
  const raw = (await (await get(`https://api.twelvedata.com/quote?symbol=${encodeURIComponent(syms)}&apikey=${encodeURIComponent(key)}`)).json()) as
    TdQuote | Record<string, TdQuote>;
  const bySym: Record<string, TdQuote> = list.length === 1 ? { [list[0].series!]: raw as TdQuote } : (raw as Record<string, TdQuote>);
  const problems: string[] = [];
  const openDay = new Map<string, string>(); // session still trading: its daily bar is incomplete
  for (const inst of list) {
    const q = bySym[inst.series!];
    if (!q || q.status === "error" || q.code) {
      const msg = `${inst.series}: ${q?.message ?? "no data"}`.slice(0, 160);
      // Twelve Data answers plan limits with 403/404 codes and a message naming the plan.
      if (q?.code === 429) throw new ProviderError(`twelvedata ${msg}`, "rate_limited");
      if (q?.code === 401) throw new ProviderError(`twelvedata ${msg}`, "auth");
      problems.push(q?.code === 403 || /plan|upgrade/i.test(msg) ? `${msg} (not in subscription)` : msg);
      continue;
    }
    const num = (x?: string) => (x != null && Number.isFinite(Number(x)) ? Number(x) : null);
    const value = num(q.close);
    const ts = q.last_quote_at ?? q.timestamp;
    if (value == null || !ts) { problems.push(`${inst.series}: missing close/timestamp`); continue; }
    out.quotes.push({
      id: inst.id, value, prev: num(q.previous_close), open: num(q.open), high: num(q.high), low: num(q.low),
      asOf: new Date(ts * 1000).toISOString(), marketOpen: typeof q.is_market_open === "boolean" ? q.is_market_open : null,
    });
    if (q.is_market_open && q.datetime) openDay.set(inst.id, q.datetime.slice(0, 10));
  }
  // Daily history, at most once a day per symbol (1 credit each).
  const have = (await db()`select instrument, max(d) d from market_series where instrument = any(${list.map((i) => i.id)}) group by 1`) as { instrument: string; d: string }[];
  const fresh = new Set(have.filter((h) => Date.now() - new Date(h.d).getTime() < 36 * 3600_000).map((h) => h.instrument));
  for (const inst of list.filter((i) => !fresh.has(i.id) && out.quotes.some((q) => q.id === i.id))) {
    try {
      const j = (await (await get(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(inst.series!)}&interval=1day&outputsize=300&apikey=${encodeURIComponent(key)}`)).json()) as {
        values?: { datetime: string; close: string }[];
      };
      for (const v of j.values ?? [])
        if (/^\d{4}-\d{2}-\d{2}$/.test(v.datetime) && v.datetime !== openDay.get(inst.id) && Number.isFinite(Number(v.close)))
          out.series.push({ id: inst.id, d: v.datetime, value: Number(v.close) });
    } catch (e) {
      problems.push(`${inst.series} history: ${(e as Error).message}`);
    }
  }
  if (!out.quotes.length) throw new ProviderError(`twelvedata: ${problems.join("; ")}`, problems.some((p) => /subscription/.test(p)) ? "plan" : "error");
  if (problems.length) out.partialErrors = problems;
  return out;
}

const FETCHERS: Record<ProviderId, (l: Instrument[]) => Promise<Fetched>> = {
  fred: fetchFred, ecb: fetchEcb, coinbase: fetchCoinbase, goldapi: fetchGoldApi, twelvedata: fetchTwelveData,
};

// ---------------------------------------------------------------- refresh

let inflight: Promise<RefreshResult> | null = null;

export interface RefreshResult {
  refreshed: string[];
  skipped: string[];
  errors: string[];
}

/** Fetch every provider whose data is older than its refresh interval (or all, with force). */
export function refreshMarkets(opts: { force?: boolean } = {}): Promise<RefreshResult> {
  if (!inflight) inflight = doRefresh(opts).finally(() => (inflight = null));
  return inflight;
}

/** Backoff after consecutive failures: 5, 10, 20 … minutes, capped at 6 hours. */
export function marketBackoffMs(failures: number) {
  return Math.min(5 * 60_000 * 2 ** Math.max(0, failures - 1), 6 * 3600_000);
}

async function doRefresh({ force = false }: { force?: boolean }): Promise<RefreshResult> {
  const sql = db();
  const res: RefreshResult = { refreshed: [], skipped: [], errors: [] };
  const last = (await sql`select provider, max(fetched_at) as at from market_quotes where error is null group by provider`) as { provider: string; at: string }[];
  const lastAt = Object.fromEntries(last.map((r) => [r.provider, new Date(r.at).getTime()]));
  const health = (await sql`select provider, consecutive_failures, next_try_at from market_providers`) as { provider: string; consecutive_failures: number; next_try_at: string | null }[];
  const hp = Object.fromEntries(health.map((h) => [h.provider, h]));

  await Promise.all(
    (Object.keys(FETCHERS) as ProviderId[]).map(async (pid) => {
      const list = INSTRUMENTS.filter((i) => i.provider === pid);
      if (!list.length) return;
      if (!providerConfigured(pid)) {
        await sql`
          insert into market_providers (provider, last_status, last_error) values (${pid}, 'not_configured', ${`missing: ${providerMissing(pid).join(", ")}`})
          on conflict (provider) do update set last_status = 'not_configured', last_error = excluded.last_error`;
        res.skipped.push(`${pid}(not configured)`);
        return;
      }
      if (!force && lastAt[pid] && Date.now() - lastAt[pid] < PROVIDERS[pid].refreshMs) {
        res.skipped.push(pid);
        return;
      }
      const h = hp[pid];
      if (!force && h?.next_try_at && new Date(h.next_try_at).getTime() > Date.now()) {
        res.skipped.push(`${pid}(backoff)`);
        return;
      }
      const t = Date.now();
      try {
        const f = await FETCHERS[pid](list);
        await sql.transaction((tx) => [
          ...f.quotes.map(
            (q) => tx`
              insert into market_quotes (instrument, value, prev_close, open, high, low, as_of, provider, fetched_at, error, market_open)
              values (${q.id}, ${q.value}, ${q.prev}, ${q.open ?? null}, ${q.high ?? null}, ${q.low ?? null}, ${q.asOf}, ${pid}, now(), null, ${q.marketOpen ?? null})
              on conflict (instrument) do update set value = excluded.value, prev_close = excluded.prev_close, open = excluded.open,
                high = excluded.high, low = excluded.low, as_of = excluded.as_of, provider = excluded.provider,
                fetched_at = now(), error = null, market_open = excluded.market_open`,
          ),
          ...(f.series.length
            ? [
                tx`
                  insert into market_series (instrument, d, value)
                  select * from unnest(${f.series.map((s) => s.id)}::text[], ${f.series.map((s) => s.d)}::date[], ${f.series.map((s) => s.value)}::float8[])
                  on conflict (instrument, d) do update set value = excluded.value`,
              ]
            : []),
          tx`
            insert into market_providers (provider, last_attempt_at, last_success_at, last_status, last_error, last_ms, consecutive_failures, next_try_at, calls_day, calls_today)
            values (${pid}, now(), now(), 'ok', ${f.partialErrors?.join("; ").slice(0, 500) ?? null}, ${Date.now() - t}, 0, null, current_date, 1)
            on conflict (provider) do update set last_attempt_at = now(), last_success_at = now(), last_status = 'ok',
              last_error = excluded.last_error, last_ms = excluded.last_ms, consecutive_failures = 0, next_try_at = null,
              calls_today = case when market_providers.calls_day = current_date then market_providers.calls_today + 1 else 1 end,
              calls_day = current_date`,
        ]);
        res.refreshed.push(`${pid}:${f.quotes.length}`);
        if (f.partialErrors?.length) res.errors.push(`[market:${pid}] ${f.partialErrors.join("; ").slice(0, 300)}`);
      } catch (e) {
        const pe = e instanceof ProviderError ? e : new ProviderError((e as Error).message);
        const msg = pe.message.replace(/apikey=[^&\s]+/gi, "apikey=***").slice(0, 300);
        const failures = (h?.consecutive_failures ?? 0) + 1;
        res.errors.push(`[market:${pid}] ${msg}`);
        // Keep the last good values; record the failure and back off before the next attempt.
        await sql`update market_quotes set error = ${msg} where provider = ${pid}`.catch(() => {});
        await sql`
          insert into market_providers (provider, last_attempt_at, last_status, last_error, last_ms, consecutive_failures, next_try_at, rate_limited, calls_day, calls_today)
          values (${pid}, now(), ${pe.kind}, ${msg}, ${Date.now() - t}, ${failures}, ${new Date(Date.now() + marketBackoffMs(failures)).toISOString()},
            ${pe.kind === "rate_limited" ? 1 : 0}, current_date, 1)
          on conflict (provider) do update set last_attempt_at = now(), last_status = excluded.last_status, last_error = excluded.last_error,
            last_ms = excluded.last_ms, consecutive_failures = excluded.consecutive_failures, next_try_at = excluded.next_try_at,
            rate_limited = market_providers.rate_limited + excluded.rate_limited,
            calls_today = case when market_providers.calls_day = current_date then market_providers.calls_today + 1 else 1 end,
            calls_day = current_date`.catch(() => {});
      }
    }),
  );
  memo = null;
  return res;
}

// ---------------------------------------------------------------- read

let memo: { at: number; snap: MarketSnapshot } | null = null;
const MEMO_MS = 60_000;

function scheduleRefreshIfStale(rows: { provider: string; fetched_at: string }[]) {
  const stale = (Object.keys(PROVIDERS) as ProviderId[]).some((pid) => {
    if (!providerConfigured(pid) || !INSTRUMENTS.some((i) => i.provider === pid)) return false;
    const t = Math.max(0, ...rows.filter((r) => r.provider === pid).map((r) => new Date(r.fetched_at).getTime()));
    return Date.now() - t > PROVIDERS[pid].refreshMs;
  });
  if (!stale) return;
  try {
    after(() => refreshMarkets().catch(() => {}));
  } catch {
    // Outside a request (scripts): the pipeline refreshes instead.
  }
}

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

function businessDaysSince(iso: string, now: Date) {
  let n = 0;
  const d = new Date(iso.slice(0, 10) + "T00:00:00Z");
  const end = new Date(isoDay(now) + "T00:00:00Z");
  while (d < end) {
    d.setUTCDate(d.getUTCDate() + 1);
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}

/** Weekend in markets' terms: Saturday, or Sunday before the Asian open (~22:00 UTC). */
function marketWeekend(now: Date) {
  const d = now.getUTCDay();
  return d === 6 || (d === 0 && now.getUTCHours() < 22);
}

/**
 * Status is derived from the data's own timestamp, never from when we fetched it.
 *   realtime (crypto, 24/7): DELAYED; STALE after 6 h without a new trade.
 *   intraday (spot metals, index quotes): MARKET CLOSED at weekends / when the venue says so,
 *     DELAYED within 24 h, otherwise STALE.
 *   daily (EOD series): END OF DAY; MARKET CLOSED at weekends; STALE when > 4 business days old.
 */
export function statusFor(
  cadence: "realtime" | "intraday" | "daily",
  asOf: string,
  now = new Date(),
  opts: { marketOpen?: boolean | null } = {},
): { status: MarketStatus; note: string } {
  const mins = Math.max(0, Math.round((now.getTime() - new Date(asOf).getTime()) / 60_000));
  const ago = mins < 90 ? `${mins} min` : `${Math.round(mins / 60)} h`;
  if (cadence === "realtime") {
    if (mins > 6 * 60) return { status: "STALE", note: `no update since ${fmtDay(asOf)} ${fmtTime(asOf)}` };
    return { status: "DELAYED", note: mins < 1 ? `as of ${fmtTime(asOf)}` : `${mins} min delayed · ${fmtTime(asOf)}` };
  }
  if (cadence === "intraday") {
    if (opts.marketOpen === false || marketWeekend(now)) {
      if (mins > 4 * 24 * 60) return { status: "STALE", note: `no update since ${fmtDay(asOf)}` };
      return { status: "MARKET CLOSED", note: `last price ${fmtDay(asOf)} ${fmtTime(asOf)}` };
    }
    if (mins > 24 * 60) return { status: "STALE", note: `no update since ${fmtDay(asOf)} ${fmtTime(asOf)}` };
    return { status: "DELAYED", note: `${ago} old · ${fmtTime(asOf)}` };
  }
  const lag = businessDaysSince(asOf, now);
  if (lag > 4) return { status: "STALE", note: `last observation ${fmtDay(asOf)}` };
  if (marketWeekend(now) || now.getUTCDay() === 0) return { status: "MARKET CLOSED", note: `last close ${fmtDay(asOf)}` };
  return { status: "END OF DAY", note: `close of ${fmtDay(asOf)}` };
}

type Health = { provider: string; last_status: string | null; last_error: string | null };

function toQuote(inst: Instrument, row: Record<string, unknown> | undefined, now: Date, health: Map<string, Health>): Quote {
  const configured = inst.provider ? providerConfigured(inst.provider) : false;
  const prov = inst.provider ? PROVIDERS[inst.provider] : null;
  const base = {
    id: inst.id,
    name: inst.name,
    short: inst.short,
    group: inst.group,
    unit: inst.unit,
    unitShort: inst.unitShort,
    digits: inst.digits,
    isYield: Boolean(inst.isYield),
    benchmark: inst.benchmark,
    cadence: inst.cadence ?? null,
    exchange: inst.exchange ?? null,
    provider: prov && configured ? { id: prov.id, name: prov.name, url: prov.url } : null,
  };
  const empty = { value: null, change: null, changePct: null, changeBasis: null, prevClose: null, open: null, high: null, low: null, asOf: null, retrievedAt: null };
  if (!inst.provider) {
    return { ...base, ...empty, status: "DATA UNAVAILABLE", statusNote: "Licensed source required", unavailable: inst.unavailable ?? "No licensed source." };
  }
  if (!configured) {
    return {
      ...base, ...empty,
      status: "SOURCE NOT CONFIGURED",
      statusNote: `${prov!.name} adapter not enabled`,
      unavailable: inst.unavailable ?? `${prov!.name} is not configured.`,
      requirement: prov!.requirement,
    };
  }
  if (!row) {
    const h = health.get(inst.provider);
    if (h && h.last_status && h.last_status !== "ok" && h.last_status !== "not_configured") {
      return {
        ...base, ...empty,
        status: "API ERROR",
        statusNote: h.last_status === "rate_limited" ? "Provider rate limit reached" : h.last_status === "auth" ? "Provider rejected the credentials" : h.last_status === "plan" ? "Not included in the provider subscription" : "Provider request failed",
        unavailable: "The provider has not returned a value for this instrument. No value is shown rather than a guess.",
        error: (h.last_error ?? "").replace(/apikey=[^&\s]+/gi, "apikey=***"),
      };
    }
    return { ...base, ...empty, status: "DATA UNAVAILABLE", statusNote: "Not yet fetched", unavailable: "The provider has not returned data yet." };
  }
  const n = (k: string) => (row[k] == null ? null : Number(row[k]));
  const value = Number(row.value);
  const prev = n("prev_close");
  const asOf = new Date(row.as_of as string).toISOString();
  const st = statusFor(inst.cadence ?? "daily", asOf, now, { marketOpen: row.market_open == null ? null : Boolean(row.market_open) });
  const change = prev != null ? value - prev : null;
  const basis =
    prev == null ? null
    : inst.cadence === "realtime" ? "vs 24 h ago"
    : inst.provider === "goldapi" ? "vs last price recorded on the previous day"
    : "vs previous close";
  return {
    ...base,
    value,
    change,
    changePct: change != null && prev ? (change / prev) * 100 : null,
    changeBasis: basis,
    prevClose: inst.cadence === "realtime" || inst.provider === "goldapi" ? null : prev,
    open: n("open"),
    high: n("high"),
    low: n("low"),
    asOf,
    retrievedAt: row.fetched_at ? new Date(row.fetched_at as string).toISOString() : null,
    status: st.status,
    statusNote: st.note,
    ...(row.error ? { error: "Latest refresh failed; showing the last value received with its original time." } : {}),
  };
}

export async function getMarketSnapshot(): Promise<MarketSnapshot> {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.snap;
  const now = new Date();
  let rows: Record<string, unknown>[] = [];
  let healthRows: Health[] = [];
  if (hasDb()) {
    try {
      [rows, healthRows] = (await Promise.all([
        db()`select instrument, value, prev_close, open, high, low, as_of, provider, fetched_at, error, market_open from market_quotes`,
        db()`select provider, last_status, last_error from market_providers`,
      ])) as [Record<string, unknown>[], Health[]];
      scheduleRefreshIfStale(rows as { provider: string; fetched_at: string }[]);
    } catch {
      rows = [];
    }
  }
  const health = new Map(healthRows.map((h) => [h.provider, h]));
  const byId = new Map(rows.map((r) => [r.instrument as string, r]));
  const fetched = rows.map((r) => new Date(r.fetched_at as string).getTime()).filter(Number.isFinite);
  const snap: MarketSnapshot = {
    // A stored row is only used if it came from the instrument's current provider.
    quotes: INSTRUMENTS.map((i) => toQuote(i, byId.get(i.id)?.provider === i.provider ? byId.get(i.id) : undefined, now, health)),
    fetchedAt: fetched.length ? new Date(Math.max(...fetched)).toISOString() : null,
  };
  memo = { at: Date.now(), snap };
  return snap;
}

/** Daily history for charts: real observations only, oldest first. */
export async function getMarketSeries(ids: string[], days = 90): Promise<Record<string, { d: string; value: number }[]>> {
  const out: Record<string, { d: string; value: number }[]> = Object.fromEntries(ids.map((id) => [id, []]));
  if (!ids.length || !hasDb()) return out;
  const rows = (await db()`
    select instrument, to_char(d, 'YYYY-MM-DD') as d, value from market_series
    where instrument = any(${ids}) and d >= current_date - ${days}::int order by d`) as { instrument: string; d: string; value: number }[];
  for (const r of rows) out[r.instrument]?.push({ d: r.d, value: Number(r.value) });
  return out;
}

/** Adapters exposed for verification scripts (scripts/market-verify.ts); not used by pages. */
export const __adapters = { fetchTwelveData, fetchGoldApi };
