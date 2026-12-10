// Verifies every priced instrument against an independent raw fetch from its provider (no mocks),
// and checks the Twelve Data adapter's parsing with Twelve Data's public demo key (EUR/USD only;
// nothing from it is stored or shown). Usage: npm run market:verify
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

const UA = { "user-agent": "SignalDesk/1.0 (+https://signaldesk-beryl-seven.vercel.app; verification)" };
const close = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

(async () => {
  const { refreshMarkets, getMarketSnapshot, __adapters } = await import("../src/lib/market/service");
  const { INSTRUMENTS } = await import("../src/lib/market/instruments");
  await refreshMarkets({ force: true });
  const snap = await getMarketSnapshot();
  const rows: string[][] = [];
  let fails = 0;
  const check = (id: string, ok: boolean, detail: string) => { if (!ok) fails++; rows.push([ok ? "PASS" : "FAIL", id, detail]); };

  for (const q of snap.quotes) {
    const inst = INSTRUMENTS.find((i) => i.id === q.id)!;
    if (q.value == null) {
      check(q.id, ["DATA UNAVAILABLE", "SOURCE NOT CONFIGURED"].includes(q.status) && !!q.unavailable, `${q.status}: no value shown, reason given`);
      continue;
    }
    try {
      if (inst.provider === "fred") {
        const csv = await (await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${inst.series}&cosd=${new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)}`, { headers: UA })).text();
        const pts = csv.trim().split("\n").slice(1).map((l) => l.split(",")).filter(([, v]) => v && v !== ".").map(([d, v]) => ({ d, v: Number(v) }));
        const [p, l] = pts.slice(-2);
        check(q.id, q.value === l.v && q.prevClose === p.v && q.asOf!.slice(0, 10) === l.d && close(q.change!, l.v - p.v, 1e-9),
          `${inst.series} ${l.d} ${l.v} (prev ${p.v}) ↔ site ${q.value} ${q.unitShort} ${q.asOf!.slice(0, 10)} ${q.status}`);
      } else if (inst.provider === "ecb") {
        const j = await (await fetch(`https://api.frankfurter.dev/v1/latest?base=USD&symbols=${inst.series}`, { headers: UA })).json();
        const raw = j.rates[inst.series!];
        const v = inst.series === "EUR" || inst.series === "GBP" ? 1 / raw : raw;
        check(q.id, close(q.value, v, 1e-9) && q.asOf!.slice(0, 10) === j.date, `ECB ${j.date} → ${v.toFixed(inst.digits + 2)} ↔ site ${q.value.toFixed(inst.digits + 2)} ${q.unitShort} ${q.status}`);
      } else if (inst.provider === "coinbase") {
        const t = await (await fetch(`https://api.exchange.coinbase.com/products/${inst.series}/ticker`, { headers: UA })).json();
        check(q.id, close(q.value, Number(t.price), 0.02) && q.status === "DELAYED", `Coinbase now ${t.price} ↔ site ${q.value} (cached ≤5 min, ${q.status} — never "live")`);
      } else if (inst.provider === "goldapi") {
        const j = await (await fetch(`https://api.gold-api.com/price/${inst.series}`, { headers: UA })).json();
        check(q.id, q.value === j.price && new Date(q.asOf!).getTime() === new Date(j.updatedAt).getTime() && j.currency === "USD",
          `gold-api ${j.symbol} ${j.price} USD @ ${j.updatedAt} ↔ site ${q.value} ${q.unitShort} @ ${q.asOf} ${q.status}; change ${q.change == null ? "not shown (no prior day recorded)" : q.change.toFixed(2)}`);
      } else {
        check(q.id, false, `no verifier for ${inst.provider}`);
      }
    } catch (e) {
      check(q.id, false, `verifier fetch failed: ${(e as Error).message}`);
    }
  }

  // Twelve Data adapter: real response, public demo key, EUR/USD only (not stored, not displayed).
  const saved = process.env.TWELVE_DATA_API_KEY;
  process.env.TWELVE_DATA_API_KEY = "demo";
  try {
    const inst = { id: "td-check", series: "EUR/USD" } as never;
    const r = await __adapters.fetchTwelveData([inst]);
    const raw = await (await fetch("https://api.twelvedata.com/quote?symbol=EUR/USD&apikey=demo")).json();
    const q = r.quotes[0];
    check("twelvedata-adapter", q.value === Number(raw.close) && q.prev === Number(raw.previous_close) && typeof q.marketOpen === "boolean",
      `demo EUR/USD close ${raw.close} prev ${raw.previous_close} ↔ adapter ${q.value} / ${q.prev}, market open ${q.marketOpen}, ${r.series.length} daily bars`);
  } catch (e) {
    check("twelvedata-adapter", false, (e as Error).message);
  } finally {
    process.env.TWELVE_DATA_API_KEY = saved ?? "";
  }

  for (const r of rows) console.log(r[0], r[1].padEnd(19), r[2]);
  console.log(`\n${rows.length - fails}/${rows.length} passed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
