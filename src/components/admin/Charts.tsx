// Small server-rendered SVG/HTML chart primitives for the admin dashboard.
// Single-series only (one hue, no legend needed); every mark has a hover tooltip
// via <title>, and each chart has a "view as table" fallback.

export function Stat({ label, value, sub, tone }: { label: string; value: string | number; sub?: string; tone?: "ok" | "warn" | "bad" }) {
  const toneCls = tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : "text-ink";
  return (
    <div className="bg-card border border-line rounded-xl p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${toneCls}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}

export function Panel({ title, children, right, className = "" }: { title: string; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <section className={`bg-card border border-line rounded-xl p-4 ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Bars({
  data,
  height = 140,
  color = "var(--geo)",
  format = (n: number) => String(n),
  tableLabel = "Value",
}: {
  data: { label: string; tick?: string; value: number; tip?: string }[];
  height?: number;
  color?: string;
  format?: (n: number) => string;
  tableLabel?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const W = 600;
  const padL = 28, padB = 18, padT = 6;
  const innerH = height - padB - padT;
  const bw = (W - padL) / Math.max(1, data.length);
  const gap = 2;
  const ticks = [0, Math.ceil(max / 2), max];
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${height}`} className="w-full h-auto" role="img" aria-label={`${tableLabel} bar chart`}>
        {ticks.map((t) => {
          const y = padT + innerH - (t / max) * innerH;
          return (
            <g key={t}>
              <line x1={padL} x2={W} y1={y} y2={y} stroke="var(--line-2)" strokeWidth={1} />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize={10} fill="var(--muted)">{t}</text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const h = (d.value / max) * innerH;
          const x = padL + i * bw + gap / 2;
          const w = Math.max(1, bw - gap);
          const y = padT + innerH - h;
          const r = Math.min(4, w / 2, h);
          return (
            <g key={i}>
              {/* hit target taller than the mark */}
              <rect x={padL + i * bw} y={padT} width={bw} height={innerH} fill="transparent">
                <title>{d.tip ?? `${d.label}: ${format(d.value)}`}</title>
              </rect>
              {h > 0 && (
                <path
                  d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`}
                  fill={color}
                  pointerEvents="none"
                />
              )}
              {d.tick && (
                <text x={x + w / 2} y={height - 4} textAnchor="middle" fontSize={10} fill="var(--muted)">{d.tick}</text>
              )}
            </g>
          );
        })}
        <line x1={padL} x2={W} y1={padT + innerH} y2={padT + innerH} stroke="var(--line)" strokeWidth={1} />
      </svg>
      <details className="mt-1">
        <summary className="text-[11px] text-muted cursor-pointer">View as table</summary>
        <table className="mt-1 text-xs w-full">
          <tbody>
            {data.map((d, i) => (
              <tr key={i} className="border-t border-line-2"><td className="py-0.5">{d.label}</td><td className="text-right tabular-nums">{format(d.value)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** Ranked horizontal bars: label, value, proportional bar. */
export function RankList({ rows, empty = "No data yet", format = (n: number) => n.toLocaleString(), color = "var(--geo)" }: {
  rows: { label: string; n: number; sub?: string }[];
  empty?: string;
  format?: (n: number) => string;
  color?: string;
}) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="space-y-2">
      {rows.map((r, i) => (
        <li key={i} title={`${r.label}: ${format(r.n)}`}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="truncate">{r.label}{r.sub && <span className="text-muted text-xs"> · {r.sub}</span>}</span>
            <span className="tabular-nums text-ink-2">{format(r.n)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-line-2 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${(r.n / max) * 100}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
