import type { TickerEntry } from "@/components/market/MarketTicker";
import { getMarketSnapshot } from "./service";

// Ticker order. Only instruments that currently have a real value are shown: anything without a
// licensed source (or whose source failed before ever returning data) is left out rather than
// shown as a placeholder. If a source is configured later, its instruments appear automatically.
const ORDER = [
  "sensex", "nifty50", "banknifty", "indiavix",
  "usdinr",
  "brent", "wti",
  "gold-spot", "silver-spot", "gold-ibja", "silver-ibja",
  "natgas",
  "ust10y",
  "spx", "nasdaq", "dow", "ftse", "nikkei",
  "eurusd", "gbpusd", "usdjpy",
  "btc", "eth",
];

export async function tickerData(): Promise<TickerEntry[]> {
  const snap = await getMarketSnapshot();
  const byId = new Map(snap.quotes.map((q) => [q.id, q]));
  return ORDER.flatMap((id): TickerEntry[] => {
    const q = byId.get(id);
    return q?.value != null ? [{ quote: q }] : [];
  });
}
