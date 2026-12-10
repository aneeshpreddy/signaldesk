import Link from "next/link";
import { INSTRUMENTS } from "@/lib/market/instruments";
import { getMarketSnapshot } from "@/lib/market/service";
import { QuoteTile } from "./Quote";

/**
 * Instruments relevant to a taxonomy node, in preference order: those filed under it, or a default
 * mix for desk roots. Lists include priced fallbacks after any instrument that may have no licensed
 * source, because the panel shows only instruments with a value.
 */
export function instrumentsForNode(nodeId: string): string[] {
  const DEFAULTS: Record<string, string[]> = {
    markets: ["sensex", "nifty50", "usdinr", "brent", "ust10y", "gold-spot", "btc", "eurusd"],
    economy: ["usdinr", "ust10y", "eurusd", "brent"],
    india: ["sensex", "nifty50", "usdinr", "gold-ibja", "brent", "gold-spot"],
    business: ["brent", "usdinr", "eurusd", "ust10y"],
    "science/energy-security": ["brent", "wti", "natgas"],
    "economy/central-banks/federal-reserve": ["ust10y", "eurusd", "usdjpy"],
    "economy/central-banks/rbi": ["usdinr", "banknifty", "ust10y"],
    "economy/interest-rates": ["ust10y", "usdinr"],
  };
  if (DEFAULTS[nodeId]) return DEFAULTS[nodeId];
  const under = INSTRUMENTS.filter((i) => i.node === nodeId || i.node.startsWith(`${nodeId}/`) || nodeId.startsWith(`${i.node}/`));
  return under.map((i) => i.id);
}

export default async function MarketPanel({ ids, title = "Market snapshot", aside = false }: { ids: string[]; title?: string; aside?: boolean }) {
  if (!ids.length) return null;
  const snap = await getMarketSnapshot().catch(() => null);
  // Only instruments with a real value; ones without a licensed source are left out, not shown as placeholders.
  const qs = (snap?.quotes ?? [])
    .filter((q) => ids.includes(q.id) && q.value != null)
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    .slice(0, aside ? 4 : 6);
  if (!qs.length) return null;
  return (
    <section aria-label={title} className={aside ? "" : "mt-6"}>
      <div className={`flex items-baseline justify-between mb-2 ${aside ? "border-t-2 border-rule pt-2" : ""}`}>
        <h2 className="kicker text-[11.5px] text-ink tracking-[0.1em]">{title}</h2>
        <Link href="/markets/snapshot" className="text-[13px] text-accent-ink hover:underline underline-offset-2">
          {aside ? "All markets →" : "All markets, sources and charts →"}
        </Link>
      </div>
      <div className={`grid gap-2 grid-cols-2 ${aside ? "" : "sm:grid-cols-3 lg:grid-cols-6"}`}>
        {qs.map((q) => <QuoteTile key={q.id} q={q} />)}
      </div>
      {aside && (
        <p className="mt-2 text-[11.5px] text-muted">Markets this story concerns, for context. It is not implied that the story moved these prices.</p>
      )}
    </section>
  );
}
