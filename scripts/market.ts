// Refresh market data now and print what is stored. Usage: npm run market [-- --force]
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

(async () => {
  const { refreshMarkets, getMarketSnapshot, getMarketSeries } = await import("../src/lib/market/service");
  const r = await refreshMarkets({ force: process.argv.includes("--force") });
  console.log(JSON.stringify(r));
  const s = await getMarketSnapshot();
  for (const q of s.quotes)
    console.log(
      q.id.padEnd(12), q.status.padEnd(17),
      q.value == null ? "—" : `${q.value.toFixed(q.digits)} ${q.unitShort}`,
      q.change == null ? "" : `${q.change >= 0 ? "+" : ""}${q.change.toFixed(q.digits)} (${q.changePct?.toFixed(2)}%) ${q.changeBasis}`,
      "|", q.statusNote, q.error ?? "",
    );
  const ser = await getMarketSeries(["brent", "usdinr", "btc"], 90);
  for (const [k, v] of Object.entries(ser)) console.log(k, v.length, "points", v[0]?.d, "→", v.at(-1)?.d);
})().catch((e) => { console.error(e); process.exit(1); });
