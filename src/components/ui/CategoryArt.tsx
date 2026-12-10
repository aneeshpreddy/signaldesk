import { LogoMark } from "@/components/brand/Logo";

// SignalDesk's own desk artwork, shown when a story has no validated photograph and no licensed
// fallback. Each desk has its own motif drawn in the theme's tokens; the story id seeds the
// composition so neighbouring cards differ. It is clearly an illustration, never a photo, so it
// can't be mistaken for an image of the event. Server-renderable (no hooks).

export type ArtDesk = "geopolitics" | "markets" | "economy" | "technology" | "business" | "india" | "science";

const LABEL: Record<ArtDesk, string> = {
  geopolitics: "Geopolitics",
  markets: "Markets",
  economy: "Economy",
  technology: "Technology",
  business: "Business",
  india: "India",
  science: "Science & Energy",
};

const LEGACY: Record<string, ArtDesk> = {
  "US–Iran–Iraq": "geopolitics", "Conflict & Security": "geopolitics", Diplomacy: "geopolitics",
  "Markets & Economy": "markets", "Sanctions & Banks": "economy", "Energy & Shipping": "science",
  "Models & Research": "technology", "Products & Launches": "technology", "Funding & Deals": "business",
  "Chips & Infrastructure": "technology", "Policy & Regulation": "technology",
};

export function artDesk(desk: string | null | undefined, category: string | null | undefined): ArtDesk {
  const d = (desk ?? "").split("/")[0];
  if (d in LABEL) return d as ArtDesk;
  return LEGACY[category ?? ""] ?? "geopolitics";
}

function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const W = 400;
const H = 240;
const f = (n: number) => Math.round(n * 10) / 10;

function Geopolitics({ s }: { s: number }) {
  const r = rng(s);
  const cx = 250 + r() * 70, cy = 120 + r() * 50, R = 150 + r() * 30;
  const lats = [-0.66, -0.33, 0, 0.33, 0.66];
  const pts = Array.from({ length: 3 }, () => [40 + r() * 320, 40 + r() * 160]);
  return (
    <g fill="none">
      <circle cx={f(cx)} cy={f(cy)} r={f(R)} stroke="var(--accent-line)" strokeWidth="1.5" />
      {lats.map((k) => (
        <ellipse key={k} cx={f(cx)} cy={f(cy + k * R)} rx={f(Math.sqrt(1 - k * k) * R)} ry={f(R * 0.12 * Math.sqrt(1 - k * k))} stroke="var(--accent-line)" strokeWidth="1" />
      ))}
      {[0.25, 0.55, 0.85].map((k) => (
        <ellipse key={k} cx={f(cx)} cy={f(cy)} rx={f(R * k)} ry={f(R)} stroke="var(--accent-line)" strokeWidth="1" />
      ))}
      <path
        d={`M${f(pts[0][0])} ${f(pts[0][1])} Q${f((pts[0][0] + pts[1][0]) / 2)} ${f(Math.min(pts[0][1], pts[1][1]) - 60)} ${f(pts[1][0])} ${f(pts[1][1])} Q${f((pts[1][0] + pts[2][0]) / 2)} ${f(Math.min(pts[1][1], pts[2][1]) - 50)} ${f(pts[2][0])} ${f(pts[2][1])}`}
        stroke="var(--accent)" strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round"
      />
      {pts.map(([x, y], i) => <circle key={i} cx={f(x)} cy={f(y)} r="4.5" fill="var(--accent)" stroke="var(--sunk)" strokeWidth="2" />)}
    </g>
  );
}

function walk(r: () => number, n: number, lo: number, hi: number) {
  let v = lo + (hi - lo) * (0.3 + r() * 0.4);
  const drift = (r() - 0.45) * 2.2;
  return Array.from({ length: n }, () => {
    v = Math.max(lo, Math.min(hi, v + drift + (r() - 0.5) * 18));
    return v;
  });
}

function Markets({ s }: { s: number }) {
  const r = rng(s);
  const n = 16;
  const ys = walk(r, n + 1, 50, 190);
  const step = (W - 40) / n;
  const line = ys.map((y, i) => `${i ? "L" : "M"}${f(20 + i * step)} ${f(y)}`).join(" ");
  return (
    <g>
      {[60, 110, 160, 210].map((y) => <line key={y} x1="0" x2={W} y1={y} y2={y} stroke="var(--accent-line)" strokeWidth="1" opacity="0.6" />)}
      {ys.slice(1).map((y, i) => {
        const o = ys[i], c = y, x = 20 + (i + 0.5) * step;
        const hi = Math.min(o, c) - 6 - r() * 10, lo = Math.max(o, c) + 6 + r() * 10;
        return (
          <g key={i} opacity="0.55">
            <line x1={f(x)} x2={f(x)} y1={f(hi)} y2={f(lo)} stroke="var(--accent-line)" strokeWidth="1.5" />
            <rect x={f(x - 5)} y={f(Math.min(o, c))} width="10" height={f(Math.max(2, Math.abs(c - o)))} rx="1.5" fill="var(--accent-line)" />
          </g>
        );
      })}
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={f(20 + n * step)} cy={f(ys[n])} r="5" fill="var(--accent)" stroke="var(--sunk)" strokeWidth="2" />
    </g>
  );
}

function Economy({ s }: { s: number }) {
  const r = rng(s);
  const n = 14;
  const hs = walk(r, n, 40, 170);
  const bw = (W - 60) / n;
  return (
    <g>
      <line x1="0" x2={W} y1="214" y2="214" stroke="var(--accent-line)" strokeWidth="1.5" />
      {hs.map((h, i) => (
        <rect key={i} x={f(30 + i * bw + 3)} y={f(214 - h)} width={f(bw - 6)} height={f(h)} rx="3" fill="var(--accent-line)" opacity={0.45 + (i / n) * 0.4} />
      ))}
      <path
        d={hs.map((h, i) => `${i ? "L" : "M"}${f(30 + (i + 0.5) * bw)} ${f(214 - h - 14)}`).join(" ")}
        fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"
      />
    </g>
  );
}

function Technology({ s }: { s: number }) {
  const r = rng(s);
  const cx = 230 + r() * 80, cy = 90 + r() * 60;
  const traces = Array.from({ length: 7 }, (_, i) => {
    const y0 = 20 + i * 32 + r() * 10;
    const xBend = 40 + r() * 120;
    const yEnd = cy - 36 + (i % 4) * 24;
    return `M0 ${f(y0)} H${f(xBend)} L${f(xBend + Math.abs(yEnd - y0) * 0.6)} ${f(yEnd)} H${f(cx - 44)}`;
  });
  return (
    <g fill="none">
      {traces.map((d, i) => <path key={i} d={d} stroke="var(--accent-line)" strokeWidth="2" strokeLinejoin="round" />)}
      {traces.map((_, i) => <circle key={`n${i}`} cx={f(cx - 44)} cy={f(cy - 36 + (i % 4) * 24)} r="3.5" fill="var(--accent-line)" />)}
      <rect x={f(cx - 44)} y={f(cy - 50)} width="100" height="100" rx="10" stroke="var(--accent)" strokeWidth="2.5" />
      <rect x={f(cx - 24)} y={f(cy - 30)} width="60" height="60" rx="5" fill="var(--accent-soft)" stroke="var(--accent-line)" strokeWidth="1.5" />
      {[0, 1, 2, 3].map((k) => (
        <line key={k} x1={f(cx - 30 + k * 26)} x2={f(cx - 30 + k * 26)} y1={f(cy + 50)} y2={f(cy + 70)} stroke="var(--accent-line)" strokeWidth="2" />
      ))}
    </g>
  );
}

function Business({ s }: { s: number }) {
  const r = rng(s);
  let x = 10;
  const blocks: { x: number; w: number; h: number }[] = [];
  while (x < W - 10) {
    const w = 28 + r() * 40;
    blocks.push({ x, w: Math.min(w, W - 10 - x), h: 50 + r() * 150 });
    x += w + 6;
  }
  const tall = blocks.reduce((a, b, i) => (b.h > blocks[a].h ? i : a), 0);
  return (
    <g>
      <line x1="0" x2={W} y1="222" y2="222" stroke="var(--accent-line)" strokeWidth="1.5" />
      {blocks.map((b, i) => (
        <g key={i}>
          <rect x={f(b.x)} y={f(222 - b.h)} width={f(b.w)} height={f(b.h)} rx="2" fill={i === tall ? "var(--accent-soft)" : "none"} stroke={i === tall ? "var(--accent)" : "var(--accent-line)"} strokeWidth={i === tall ? 2.5 : 1.5} />
          {Array.from({ length: Math.floor(b.h / 22) }, (_, k) => (
            <line key={k} x1={f(b.x + 6)} x2={f(b.x + b.w - 6)} y1={f(222 - b.h + 14 + k * 22)} y2={f(222 - b.h + 14 + k * 22)} stroke="var(--accent-line)" strokeWidth="1" opacity="0.6" />
          ))}
        </g>
      ))}
    </g>
  );
}

function India({ s }: { s: number }) {
  const r = rng(s);
  const cx = 120 + r() * 160, cy = 175;
  return (
    <g fill="none">
      {[150, 115, 80].map((rad, i) => (
        <path key={rad} d={`M${f(cx - rad)} ${cy} A${rad} ${rad} 0 0 1 ${f(cx + rad)} ${cy}`} stroke={i === 2 ? "var(--accent)" : "var(--accent-line)"} strokeWidth={i === 2 ? 2.5 : 1.5} />
      ))}
      {Array.from({ length: 9 }, (_, k) => {
        const a = Math.PI * (0.1 + (k / 8) * 0.8);
        return <line key={k} x1={f(cx - Math.cos(a) * 92)} y1={f(cy - Math.sin(a) * 92)} x2={f(cx - Math.cos(a) * 104)} y2={f(cy - Math.sin(a) * 104)} stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />;
      })}
      {[cy, cy + 16, cy + 30, cy + 42].map((y, i) => (
        <line key={y} x1={f(20 + i * 18)} x2={f(W - 20 - i * 18)} y1={y} y2={y} stroke="var(--accent-line)" strokeWidth="1.5" opacity={1 - i * 0.18} />
      ))}
    </g>
  );
}

function Science({ s }: { s: number }) {
  const r = rng(s);
  const waves = [0, 1, 2, 3].map((k) => {
    const amp = 18 + r() * 30, ph = r() * Math.PI * 2, per = 140 + r() * 80, y0 = 70 + k * 34;
    return Array.from({ length: 41 }, (_, i) => {
      const x = (i / 40) * W;
      return `${i ? "L" : "M"}${f(x)} ${f(y0 + Math.sin((x / per) * Math.PI * 2 + ph) * amp)}`;
    }).join(" ");
  });
  return (
    <g fill="none">
      {waves.map((d, i) => <path key={i} d={d} stroke={i === 1 ? "var(--accent)" : "var(--accent-line)"} strokeWidth={i === 1 ? 2.5 : 1.5} />)}
      {[0, 1, 2].map((k) => (
        <line key={k} x1={f(60 + k * 140)} x2={f(60 + k * 140)} y1="0" y2={H} stroke="var(--accent-line)" strokeWidth="1" strokeDasharray="2 6" />
      ))}
    </g>
  );
}

const MOTIF: Record<ArtDesk, (p: { s: number }) => React.ReactNode> = {
  geopolitics: Geopolitics, markets: Markets, economy: Economy, technology: Technology,
  business: Business, india: India, science: Science,
};

export default function CategoryArt({
  desk,
  category,
  seed = 1,
  compact = false,
}: {
  desk?: string | null;
  category?: string | null;
  seed?: number;
  compact?: boolean;
}) {
  const d = artDesk(desk, category);
  const Motif = MOTIF[d];
  return (
    <div aria-hidden className="absolute inset-0 bg-sunk overflow-hidden" data-art={d}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        {/* The motif builds its own generator from the seed, so every render (including React's
            development double render) draws the same shapes on server and client. */}
        <Motif s={seed + d.length * 7919} />
      </svg>
      {!compact && (
        <>
          <span className="absolute left-3 bottom-3 kicker text-ink-2 bg-card/90 px-1.5 py-0.5">{category && !LEGACY[category] ? category : LABEL[d]}</span>
          <LogoMark className="absolute right-3 top-3 h-5 w-5 text-muted opacity-70" />
        </>
      )}
    </div>
  );
}
