// Client-safe formatting for market quotes (no server imports).
import type { MarketStatus, Quote } from "./service";

export function fmtValue(q: Pick<Quote, "value" | "digits">, v: number | null = q.value) {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toLocaleString("en-US", { minimumFractionDigits: q.digits, maximumFractionDigits: q.digits });
}

/** Signed change. Yields move in basis points. */
export function fmtChange(q: Quote) {
  if (q.change == null) return null;
  if (q.isYield) {
    const bp = Math.round(q.change * 100);
    return `${bp > 0 ? "+" : bp < 0 ? "−" : "±"}${Math.abs(bp)} bp`;
  }
  const v = Math.abs(q.change).toLocaleString("en-US", { minimumFractionDigits: q.digits, maximumFractionDigits: q.digits });
  return `${direction(q) > 0 ? "+" : direction(q) < 0 ? "−" : "±"}${v}`;
}

export function fmtPct(q: Quote) {
  if (q.changePct == null || q.isYield) return null;
  const p = q.changePct;
  return `${p > 0.005 ? "+" : p < -0.005 ? "−" : "±"}${Math.abs(p).toFixed(2)}%`;
}

/** 1 up, -1 down, 0 unchanged at the displayed precision. */
export function direction(q: Quote) {
  if (q.change == null) return 0;
  const eps = q.isYield ? 0.005 : 0.5 * 10 ** -q.digits;
  return Math.abs(q.change) < eps ? 0 : q.change > 0 ? 1 : -1;
}

/** Short source label: the underlying publisher, not just the distributor. */
export function sourceShort(q: Pick<Quote, "provider" | "group">) {
  if (!q.provider) return null;
  if (q.provider.id === "ecb") return "ECB";
  if (q.provider.id === "coinbase") return "Coinbase";
  if (q.provider.id === "goldapi") return "gold-api.com";
  if (q.provider.id === "twelvedata") return "Twelve Data";
  return q.group === "rates" ? "Fed H.15" : "EIA";
}

export const STATUS_SHORT: Record<MarketStatus, string> = {
  LIVE: "Live",
  DELAYED: "Delayed",
  "END OF DAY": "End of day",
  "MARKET CLOSED": "Closed",
  STALE: "Stale",
  "SOURCE NOT CONFIGURED": "Not configured",
  "API ERROR": "Source error",
  "DATA UNAVAILABLE": "Unavailable",
};

/** Sentence read by screen readers for one quote. */
export function spoken(q: Quote) {
  if (q.value == null) return `${q.name}: ${STATUS_SHORT[q.status].toLowerCase()}. ${q.unavailable ?? ""}`;
  const dir = direction(q);
  const ch = fmtChange(q);
  const pct = fmtPct(q);
  return [
    `${q.name}: ${fmtValue(q)} ${q.unit}`,
    ch ? `${dir > 0 ? "up" : dir < 0 ? "down" : "unchanged"} ${ch.replace(/^[+−±]/, "")}${pct ? `, ${pct.replace(/^[+−±]/, "")}` : ""} ${q.changeBasis ?? ""}` : "",
    `${STATUS_SHORT[q.status].toLowerCase()}, ${q.statusNote}`,
    `source ${sourceShort(q)}`,
  ]
    .filter(Boolean)
    .join(". ");
}
