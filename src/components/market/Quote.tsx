import Link from "next/link";
import { direction, fmtChange, fmtPct, fmtValue, sourceShort, STATUS_SHORT } from "@/lib/market/format";
import type { MarketStatus, Quote } from "@/lib/market/service";

const BADGE: Record<MarketStatus, string> = {
  LIVE: "border-up text-up",
  DELAYED: "border-warn text-warn",
  "END OF DAY": "border-line text-ink-2",
  "MARKET CLOSED": "border-line text-muted",
  STALE: "border-down text-down",
  "SOURCE NOT CONFIGURED": "border-dashed border-line text-muted",
  "API ERROR": "border-down text-down",
  "DATA UNAVAILABLE": "border-dashed border-line text-muted",
};

/** Status chip: always a word, never colour alone. */
export function StatusBadge({ status }: { status: MarketStatus }) {
  return (
    <span className={`inline-flex items-center h-5 px-1.5 rounded-sm border text-[10.5px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap ${BADGE[status]}`}>
      {STATUS_SHORT[status]}
    </span>
  );
}

export function Change({ q, className = "" }: { q: Quote; className?: string }) {
  const ch = fmtChange(q);
  if (!ch) return null;
  const dir = direction(q);
  const pct = fmtPct(q);
  return (
    <span className={`font-mono tabular-nums ${dir > 0 ? "text-up" : dir < 0 ? "text-down" : "text-muted"} ${className}`}>
      <span aria-hidden>{dir > 0 ? "▲" : dir < 0 ? "▼" : "■"} </span>
      <span className="sr-only">{dir > 0 ? "up " : dir < 0 ? "down " : "unchanged "}</span>
      {ch}
      {pct && <> ({pct})</>}
    </span>
  );
}

/** Compact tile for panels on desk and story pages. */
export function QuoteTile({ q }: { q: Quote }) {
  return (
    <Link href={`/markets/snapshot#${q.id}`} className="block rounded-[4px] border border-line bg-card px-3 py-2.5 hover:border-ink-2 min-w-0">
      <span className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-ink truncate">{q.short}</span>
        <StatusBadge status={q.status} />
      </span>
      {q.value != null ? (
        <>
          <span className="mt-1 block font-mono text-[18px] tabular-nums text-ink">
            {fmtValue(q)}
            {q.unitShort === "%" ? "%" : ""} <span className="text-[11px] text-muted font-sans">{q.unitShort !== "%" ? q.unitShort : ""}</span>
          </span>
          <Change q={q} className="block text-[12px]" />
          <span className="mt-0.5 block text-[11px] text-muted truncate">
            {q.statusNote} · {sourceShort(q)}
          </span>
        </>
      ) : (
        <span className="mt-1 block text-[12px] text-muted">No licensed source configured</span>
      )}
    </Link>
  );
}
