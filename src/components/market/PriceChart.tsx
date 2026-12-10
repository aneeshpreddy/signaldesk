"use client";

// Single-series daily line chart for the Market Snapshot.
// Plots only real observations on a true date axis (weekends and holidays are gaps in time, not
// interpolated values). Crosshair + tooltip on pointer and arrow keys; a data table is always
// available underneath, so nothing is gated behind hover.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export interface Point {
  d: string;
  value: number;
}

const RANGES = [
  { id: "1m", label: "1M", days: 31 },
  { id: "3m", label: "3M", days: 92 },
  { id: "1y", label: "1Y", days: 366 },
] as const;

const H = 180;
const PAD = { top: 14, right: 56, bottom: 24, left: 8 };

function niceTicks(min: number, max: number, count = 4) {
  if (min === max) return [min];
  const span = max - min;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

const day = (s: string) => new Date(`${s}T00:00:00Z`).getTime();
const fmtDate = (s: string, long = false) =>
  new Date(`${s}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(long ? { year: "numeric" } : {}), timeZone: "UTC" });

export default function PriceChart({ name, points, digits, unit }: { name: string; points: Point[]; digits: number; unit: string }) {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("3m");
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = useMemo(() => {
    if (!points.length) return [];
    const end = day(points[points.length - 1].d);
    const days = RANGES.find((r) => r.id === range)!.days;
    return points.filter((p) => day(p.d) >= end - days * 86400_000);
  }, [points, range]);

  const fmt = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

  if (points.length < 2) {
    return <p className="text-[13px] text-muted">Not enough history has been collected to draw a chart yet.</p>;
  }

  const innerW = Math.max(0, w - PAD.left - PAD.right);
  const innerH = H - PAD.top - PAD.bottom;
  const x0 = day(pts[0].d);
  const x1 = day(pts[pts.length - 1].d);
  const vals = pts.map((p) => p.value);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const padV = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.08;
  const yTicks = niceTicks(lo - padV, hi + padV);
  const y0 = Math.min(lo - padV, yTicks[0]);
  const y1 = Math.max(hi + padV, yTicks[yTicks.length - 1]);
  const X = (d: string) => PAD.left + (x1 === x0 ? innerW / 2 : ((day(d) - x0) / (x1 - x0)) * innerW);
  const Y = (v: number) => PAD.top + innerH - ((v - y0) / (y1 - y0 || 1)) * innerH;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${X(p.d).toFixed(1)},${Y(p.value).toFixed(1)}`).join("");

  // Month labels: first observation of each month, thinned to fit.
  // (A partial first month is skipped so its label does not sit at the left edge.)
  const months = pts.filter((p, i) => (i === 0 ? range === "1m" || p.d.slice(8) <= "05" : p.d.slice(0, 7) !== pts[i - 1].d.slice(0, 7)));
  const every = Math.max(1, Math.ceil(months.length / Math.max(2, Math.floor(innerW / 64))));
  const xTicks = months.filter((_, i) => i % every === 0);

  const last = pts[pts.length - 1];
  const h = hover != null ? pts[Math.min(hover, pts.length - 1)] : null;
  const first = pts[0];
  const change = last.value - first.value;

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = 0;
    for (let i = 1; i < pts.length; i++) if (Math.abs(X(pts[i].d) - px) < Math.abs(X(pts[best].d) - px)) best = i;
    setHover(best);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const cur = hover ?? pts.length - 1;
    const next = e.key === "ArrowLeft" ? cur - 1 : e.key === "ArrowRight" ? cur + 1 : e.key === "Home" ? 0 : e.key === "End" ? pts.length - 1 : null;
    if (next == null) return;
    e.preventDefault();
    setHover(Math.max(0, Math.min(pts.length - 1, next)));
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="text-[12px] text-muted">
          {fmtDate(first.d)} – {fmtDate(last.d, true)} ·{" "}
          <span className="font-mono tabular-nums text-ink-2">
            {change >= 0 ? "+" : "−"}
            {fmt(Math.abs(change))}
          </span>{" "}
          over the period
        </p>
        <div role="group" aria-label={`${name} chart range`} className="inline-flex rounded-full border border-line p-0.5 text-[12px]">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={range === r.id}
              onClick={() => {
                setRange(r.id);
                setHover(null);
              }}
              className={`min-w-9 h-7 px-2 rounded-full ${range === r.id ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <div ref={box} className="relative" style={{ height: H }}>
        {w > 0 && (
          <svg
            width={w}
            height={H}
            role="img"
            aria-label={`${name}, daily values from ${fmtDate(first.d)} to ${fmtDate(last.d, true)}. Latest ${fmt(last.value)} ${unit}. Use arrow keys to read values; a data table follows.`}
            tabIndex={0}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            onKeyDown={onKey}
            onBlur={() => setHover(null)}
            className="block touch-pan-y focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={PAD.left + innerW} y1={Y(t)} y2={Y(t)} stroke="var(--line)" strokeWidth={1} />
                <text x={PAD.left + innerW + 6} y={Y(t)} dy="0.32em" className="fill-[var(--muted)] font-mono text-[10.5px] tabular-nums">
                  {t.toLocaleString("en-US", { maximumFractionDigits: Math.max(0, digits) })}
                </text>
              </g>
            ))}
            {xTicks.map((p) => (
              <text key={p.d} x={X(p.d)} y={H - 6} textAnchor="middle" className="fill-[var(--muted)] text-[10.5px]">
                {new Date(`${p.d}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC", ...(range === "1m" ? { day: "numeric" } : {}) })}
              </text>
            ))}
            <path d={line} fill="none" stroke="var(--chart)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={X(last.d)} cy={Y(last.value)} r={4} fill="var(--chart)" stroke="var(--card)" strokeWidth={2} />
            {h && (
              <g aria-hidden>
                <line x1={X(h.d)} x2={X(h.d)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--muted)" strokeWidth={1} />
                <circle cx={X(h.d)} cy={Y(h.value)} r={4.5} fill="var(--chart)" stroke="var(--card)" strokeWidth={2} />
              </g>
            )}
          </svg>
        )}
        {h && w > 0 && (
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 rounded-[4px] border border-line bg-card px-2.5 py-1.5 shadow-sm text-[12px] whitespace-nowrap"
            style={{ left: Math.min(Math.max(0, X(h.d) - 60), w - 130) }}
          >
            <span className="font-mono font-semibold tabular-nums text-ink">{fmt(h.value)}</span> <span className="text-muted">{unit}</span>
            <br />
            <span className="text-muted">{fmtDate(h.d, true)}</span>
          </div>
        )}
      </div>
      <details className="mt-2 text-[12px]">
        <summary className="cursor-pointer text-muted hover:text-ink">Data table ({pts.length} observations)</summary>
        <div className="mt-2 max-h-56 overflow-auto border border-line">
          <table className="w-full text-left">
            <caption className="sr-only">{name}, daily observations</caption>
            <thead className="sticky top-0 bg-sunk">
              <tr>
                <th scope="col" className="px-2 py-1 font-semibold">Date</th>
                <th scope="col" className="px-2 py-1 font-semibold text-right">Value ({unit})</th>
              </tr>
            </thead>
            <tbody>
              {[...pts].reverse().map((p) => (
                <tr key={p.d} className="border-t border-line">
                  <td className="px-2 py-1">{fmtDate(p.d, true)}</td>
                  <td className="px-2 py-1 text-right font-mono tabular-nums">{fmt(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
