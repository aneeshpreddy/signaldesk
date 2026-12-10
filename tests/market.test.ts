import assert from "node:assert/strict";
import { test } from "node:test";
import { direction, fmtChange, fmtPct } from "../src/lib/market/format";
import { INSTRUMENTS, PROVIDERS } from "../src/lib/market/instruments";
import { marketBackoffMs, providerConfigured, statusFor, type Quote } from "../src/lib/market/service";
import { nodeById } from "../src/lib/taxonomy";

test("every instrument is well-formed and linked to a real taxonomy node", () => {
  const ids = new Set<string>();
  for (const i of INSTRUMENTS) {
    assert.ok(!ids.has(i.id), `duplicate ${i.id}`);
    ids.add(i.id);
    assert.ok(nodeById(i.node), `${i.id}: unknown node ${i.node}`);
    assert.ok(i.unit && i.benchmark && i.via.length, `${i.id}: missing unit/benchmark/terms`);
    if (i.provider) {
      assert.ok(PROVIDERS[i.provider], `${i.id}: unknown provider`);
      assert.ok(i.series && i.cadence, `${i.id}: provider needs series and cadence`);
    } else {
      assert.ok(i.unavailable, `${i.id}: unavailable instruments must say why`);
    }
  }
});

test("Indian and international precious-metal benchmarks are distinct, with the right units", () => {
  const g = (id: string) => INSTRUMENTS.find((i) => i.id === id)!;
  assert.equal(g("gold-ibja").unitShort, "₹/10 g");
  assert.equal(g("silver-ibja").unitShort, "₹/kg");
  assert.equal(g("gold-spot").unitShort, "$/oz");
  assert.equal(g("silver-spot").unitShort, "$/oz");
  // Spot prices are never presented as an Indian benchmark or converted into rupees.
  assert.notEqual(g("gold-spot").provider, g("gold-ibja").provider);
  assert.match(g("gold-spot").benchmark, /Not an Indian price/);
  assert.equal(g("brent").unitShort, "$/bbl");
  assert.equal(g("wti").unitShort, "$/bbl");
});

test("licence-gated instruments: no source, or a credential-gated adapter that is off by default", () => {
  for (const id of ["spx", "nasdaq", "dow", "gold-ibja", "silver-ibja"])
    assert.equal(INSTRUMENTS.find((i) => i.id === id)!.provider, null, id);
  for (const id of ["sensex", "nifty50", "banknifty", "indiavix", "ftse", "nikkei"])
    assert.equal(INSTRUMENTS.find((i) => i.id === id)!.provider, "twelvedata", id);
  const saved = { k: process.env.TWELVE_DATA_API_KEY, l: process.env.TWELVE_DATA_DISPLAY_LICENSED };
  process.env.TWELVE_DATA_API_KEY = "x";
  delete process.env.TWELVE_DATA_DISPLAY_LICENSED;
  assert.equal(providerConfigured("twelvedata"), false, "a key alone must not enable public display");
  process.env.TWELVE_DATA_DISPLAY_LICENSED = "yes";
  assert.equal(providerConfigured("twelvedata"), false);
  process.env.TWELVE_DATA_DISPLAY_LICENSED = "true";
  assert.equal(providerConfigured("twelvedata"), true);
  process.env.TWELVE_DATA_API_KEY = saved.k ?? "";
  if (saved.l === undefined) delete process.env.TWELVE_DATA_DISPLAY_LICENSED; else process.env.TWELVE_DATA_DISPLAY_LICENSED = saved.l;
  assert.equal(providerConfigured("goldapi"), true, "no-key providers are always on");
});

test("market backoff grows exponentially and is capped", () => {
  assert.equal(marketBackoffMs(1), 5 * 60_000);
  assert.equal(marketBackoffMs(2), 10 * 60_000);
  assert.equal(marketBackoffMs(20), 6 * 3600_000);
});

test("status: real-time quotes are never labelled live, daily series are dated", () => {
  const now = new Date("2026-12-10T12:00:00Z"); // Thursday
  assert.equal(statusFor("realtime", "2026-12-10T11:59:30Z", now).status, "DELAYED");
  assert.equal(statusFor("daily", "2026-12-09T15:00:00Z", now).status, "END OF DAY");
  assert.match(statusFor("daily", "2026-12-09T15:00:00Z", now).note, /9 Dec/);
  assert.equal(statusFor("daily", "2026-11-27T00:00:00Z", now).status, "STALE"); // stale series
  assert.equal(statusFor("realtime", "2026-12-10T02:00:00Z", now).status, "STALE"); // no trade for 10 h
  // Intraday spot: dated age while trading, closed at weekends or when the venue says so, stale after a day.
  assert.equal(statusFor("intraday", "2026-12-10T06:58:00Z", now).status, "DELAYED");
  assert.match(statusFor("intraday", "2026-12-10T06:58:00Z", now).note, /5 h old/);
  assert.equal(statusFor("intraday", "2026-12-10T10:00:00Z", now, { marketOpen: false }).status, "MARKET CLOSED");
  assert.equal(statusFor("intraday", "2026-12-08T10:00:00Z", now).status, "STALE");
  assert.equal(statusFor("intraday", "2026-12-11T20:00:00Z", new Date("2026-12-12T10:00:00Z")).status, "MARKET CLOSED");
  assert.equal(statusFor("daily", "2026-12-11T00:00:00Z", new Date("2026-12-12T10:00:00Z")).status, "MARKET CLOSED"); // Saturday
});

test("change formatting: signed, yields in basis points, no fake precision", () => {
  const base = { digits: 2, isYield: false, change: 1.234, changePct: 0.5 } as unknown as Quote;
  assert.equal(fmtChange(base), "+1.23");
  assert.equal(fmtPct(base), "+0.50%");
  const y = { ...base, isYield: true, change: -0.031 } as Quote;
  assert.equal(fmtChange(y), "−3 bp");
  assert.equal(fmtPct(y), null);
  assert.equal(direction({ ...base, change: 0.001 } as Quote), 0);
  assert.equal(fmtChange({ ...base, change: null } as Quote), null);
});
