// Hero backdrop for the introduction: a faint globe wireframe (global coverage) inside a compass
// bezel with degree ticks (orientation), with two signal points travelling the outer ring
// (information in motion). Pure SVG + CSS motion path; under prefers-reduced-motion the points
// stay still (see .orbit-dot in globals.css). The logo sits on a paper-coloured disc at the centre.

const R = 236; // globe radius
const RING = 318; // compass ring radius
const LATS = [-170, -95, 0, 95, 170];
const MERIDIANS = [88, 168];

const circlePath = (r: number) => `M ${r} 0 A ${r} ${r} 0 1 1 ${-r} 0 A ${r} ${r} 0 1 1 ${r} 0`;

export default function Orbits({ className = "" }: { className?: string }) {
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5);
  return (
    <svg viewBox="-340 -340 680 680" className={className} aria-hidden fill="none">
      {/* compass bezel */}
      <circle r={RING} stroke="var(--accent-line)" strokeWidth="1" />
      {ticks.map((deg) => {
        const major = deg % 45 === 0;
        const a = (deg * Math.PI) / 180;
        const r1 = RING - (major ? 12 : 5);
        return (
          <line
            key={deg}
            x1={Math.cos(a) * r1}
            y1={Math.sin(a) * r1}
            x2={Math.cos(a) * RING}
            y2={Math.sin(a) * RING}
            stroke={major ? "var(--accent)" : "var(--accent-line)"}
            strokeOpacity={major ? 0.55 : 1}
            strokeWidth={major ? 1.4 : 1}
          />
        );
      })}
      {/* globe */}
      <g stroke="var(--accent-line)" strokeWidth="1">
        <circle r={R} />
        {LATS.map((y) => {
          const rx = Math.sqrt(R * R - y * y);
          return <ellipse key={y} cx="0" cy={y} rx={rx} ry={rx * 0.16} />;
        })}
        {MERIDIANS.map((rx) => (
          <ellipse key={rx} rx={rx} ry={R} />
        ))}
        <line x1="0" y1={-R} x2="0" y2={R} />
      </g>
      {/* clear field for the mark */}
      <circle r="104" fill="var(--paper)" />
      <circle r="104" stroke="var(--accent-line)" strokeWidth="1" />
      {/* signal points on the compass ring */}
      {[
        { dur: 48, delay: 0 },
        { dur: 48, delay: -24 },
      ].map((d, i) => (
        <circle
          key={i}
          r="4.5"
          className="orbit-dot"
          fill="var(--accent)"
          style={{ offsetPath: `path("${circlePath(RING)}")`, animationDuration: `${d.dur}s`, animationDelay: `${d.delay}s` }}
        />
      ))}
    </svg>
  );
}
