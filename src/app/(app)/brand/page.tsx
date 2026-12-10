import Link from "next/link";
import { Logo, LogoMark } from "@/components/brand/Logo";

export const metadata = { title: "Brand & design system — SignalDesk" };

// Living reference for the identity and tokens. The light/dark panels set data-theme locally, so
// they render with the real token values from globals.css rather than copies.

const COLOURS: { group: string; tokens: { name: string; light: string; dark: string; use: string }[] }[] = [
  {
    group: "Surfaces & text",
    tokens: [
      { name: "--paper", light: "#f7f5f0", dark: "#0e1116", use: "Page background" },
      { name: "--card", light: "#ffffff", dark: "#151a21", use: "Raised surfaces" },
      { name: "--ink", light: "#171a20", dark: "#e7eaef", use: "Headlines, body, primary buttons" },
      { name: "--ink-2", light: "#363c48", dark: "#c3c9d3", use: "Summaries" },
      { name: "--muted", light: "#5d6371", dark: "#98a1ae", use: "Metadata" },
      { name: "--line", light: "#e2ddd2", dark: "#252e3a", use: "Dividers" },
    ],
  },
  {
    group: "Brand",
    tokens: [
      { name: "--navy", light: "#101b2c", dark: "#0a1019", use: "Deep brand surface" },
      { name: "--accent", light: "#34557f", dark: "#8eaad0", use: "Steel blue: signal pulse, focus, active nav" },
      { name: "--accent-ink", light: "#2d4b72", dark: "#a9c0df", use: "Links, “Desk”" },
      { name: "--accent-soft", light: "#e3e8ef", dark: "#1d2939", use: "Blue-grey: selected nav, chips" },
    ],
  },
  {
    group: "Status",
    tokens: [
      { name: "--breaking", light: "#a8322a", dark: "#ee8077", use: "Breaking label (restrained red)" },
      { name: "--developing", light: "#8a5a12", dark: "#e9b25e", use: "Developing label, delayed data" },
      { name: "--up", light: "#1d7148", dark: "#5cc191", use: "Rising prices" },
      { name: "--down", light: "#b0362c", dark: "#ee8077", use: "Falling prices" },
    ],
  },
];

const TYPE = [
  { label: "Display · Newsreader 600", cls: "font-serif text-[44px] font-semibold tracking-[-0.02em] leading-[1.04]", sample: "The world, in context." },
  { label: "Headline · Newsreader 600", cls: "font-serif text-[28px] font-semibold leading-[1.15]", sample: "Central banks hold rates as oil climbs" },
  { label: "Card headline · Newsreader 600", cls: "font-serif text-[19px] font-semibold leading-[1.22]", sample: "Chipmakers race to expand capacity in Asia" },
  { label: "Body · Inter 400", cls: "text-[16px] leading-relaxed", sample: "Reports from wire services, publishers and social feeds are merged into one story, then summarised with citations." },
  { label: "Label · Inter 600, uppercase", cls: "kicker text-accent-ink", sample: "Markets & Finance" },
  { label: "Figures · JetBrains Mono", cls: "font-mono text-[15px] tabular-nums", sample: "12 sources · 3h ago · 1.0842" },
];

function Panel({ theme, children }: { theme: "light" | "dark"; children: React.ReactNode }) {
  return (
    <div data-theme={theme} className="bg-paper text-ink border border-line rounded-[4px] p-6 md:p-8 flex flex-col gap-6">
      <p className="kicker text-muted">{theme === "light" ? "Light" : "Dark"}</p>
      {children}
    </div>
  );
}

function Swatch({ hex }: { hex: string }) {
  if (!hex) return <span className="text-muted text-[12px]">tuned per theme</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-block w-5 h-5 rounded-[3px] border border-line" style={{ background: hex }} aria-hidden />
      <span className="font-mono text-[12px]">{hex}</span>
    </span>
  );
}

export default function Brand() {
  return (
    <main className="mx-auto max-w-[1080px] px-4 pt-8 md:pt-12 pb-4 text-ink-2">
      <p className="kicker text-accent-ink">Brand</p>
      <h1 className="mt-1 font-serif text-[36px] md:text-[44px] font-bold tracking-[-0.015em] leading-tight text-ink">Identity &amp; design system</h1>
      <p className="mt-3 max-w-[680px] text-[17px] leading-relaxed">
        The mark joins three ideas: a compass bezel with a north pointer (orientation), a globe meridian (global
        coverage) and a signal pulse cutting across it (information rising out of noise, which also reads as a market
        tick). The serif wordmark keeps the voice of a newspaper; “Desk” carries the accent.
      </p>

      <h2 className="mt-12 kicker text-ink tracking-[0.1em] border-t-2 border-rule pt-2">Logo</h2>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        {(["light", "dark"] as const).map((t) => (
          <Panel key={t} theme={t}>
            <Logo size="lg" />
            <Logo tagline />
            <div className="flex items-end gap-6">
              <LogoMark className="h-16 w-16" />
              <LogoMark className="h-10 w-10" />
              <LogoMark className="h-6 w-6" />
              <LogoMark className="h-4 w-4" />
            </div>
          </Panel>
        ))}
      </div>
      <div data-theme="dark" className="mt-5 bg-paper text-ink rounded-[4px] p-6 md:p-8 flex flex-wrap items-center gap-8">
        <span className="inline-flex items-center gap-3">
          <LogoMark className="h-12 w-12" pulse="var(--accent)" />
          <span className="font-serif text-[30px] font-bold tracking-[-0.02em]">Signal<span className="text-accent-ink">Desk</span></span>
        </span>
        <p className="text-[13px] text-muted max-w-sm">On the dark surface the same tokens retune: the pulse becomes #8eaad0 and “Desk” #a9c0df, so contrast holds without a separate logo.</p>
      </div>
      <p className="mt-4 text-[14px]">
        SVG files:{" "}
        {["logo-light", "logo-dark", "mark-light", "mark-dark"].map((f, i) => (
          <span key={f}>
            {i > 0 && " · "}
            <a href={`/brand/signaldesk-${f}.svg`} className="text-accent-ink underline underline-offset-2">{f}.svg</a>
          </span>
        ))}
        {" · "}
        <a href="/icon.svg" className="text-accent-ink underline underline-offset-2">favicon</a> (follows the OS colour scheme)
      </p>
      <ul className="mt-4 text-[14px] list-disc pl-5 space-y-1">
        <li>Clear space around the logo: at least the height of the pointer notch (¼ of the mark).</li>
        <li>Minimum size: mark 16 px; full logo 96 px wide.</li>
        <li>Never recolour the ring and pulse the same colour, add effects, or set the wordmark in another face.</li>
      </ul>

      <h2 className="mt-12 kicker text-ink tracking-[0.1em] border-t-2 border-rule pt-2">Colour</h2>
      <div className="mt-5 grid gap-8 md:grid-cols-3">
        {COLOURS.map((g) => (
          <div key={g.group}>
            <p className="font-semibold text-ink text-[14px]">{g.group}</p>
            <table className="mt-2 w-full text-[13px]">
              <thead className="sr-only">
                <tr><th>Token</th><th>Light</th><th>Dark</th></tr>
              </thead>
              <tbody>
                {g.tokens.map((t) => (
                  <tr key={t.name} className="border-t border-line align-top">
                    <td className="py-2 pr-2">
                      <span className="font-mono text-[12px] text-ink">{t.name}</span>
                      <span className="block text-muted text-[12px]">{t.use}</span>
                    </td>
                    <td className="py-2 pr-2"><Swatch hex={t.light} /></td>
                    <td className="py-2"><Swatch hex={t.dark} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-muted">Text colours meet WCAG AA on their surfaces (ink 16.8:1, muted 5.9:1, accent-ink 6.1:1 on paper). The dark theme is tuned separately, not inverted.</p>

      <h2 className="mt-12 kicker text-ink tracking-[0.1em] border-t-2 border-rule pt-2">Type</h2>
      <dl className="mt-5 divide-y divide-line">
        {TYPE.map((t) => (
          <div key={t.label} className="py-4 grid gap-2 md:grid-cols-[220px_minmax(0,1fr)] md:items-baseline">
            <dt className="text-[12px] text-muted">{t.label}</dt>
            <dd className={`text-ink ${t.cls}`}>{t.sample}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mt-12 kicker text-ink tracking-[0.1em] border-t-2 border-rule pt-2">Components</h2>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        {(["light", "dark"] as const).map((t) => (
          <Panel key={t} theme={t}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="kicker inline-flex items-center gap-1 text-breaking"><span aria-hidden className="w-1.5 h-1.5 rounded-full bg-breaking" />Breaking</span>
              <span className="kicker text-developing">Developing</span>
              <span className="kicker text-accent-ink">Technology &amp; AI</span>
            </div>
            <div className="flex flex-wrap gap-3">
              <span className="inline-flex items-center h-11 px-5 rounded-full bg-ink text-paper font-semibold text-[14px]">Primary action</span>
              <span className="inline-flex items-center h-11 px-5 rounded-full border border-line text-ink font-semibold text-[14px]">Secondary</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {["Oil", "Federal Reserve", "Nvidia"].map((c) => (
                <span key={c} className="inline-flex items-center gap-1.5 h-8 px-3 text-[13px] border border-line bg-card rounded-full text-ink-2">
                  {c} <span className="font-mono text-[11px] text-muted">4</span>
                </span>
              ))}
            </div>
            <div className="bg-card border border-line rounded-[4px] p-4">
              <p className="kicker text-accent-ink">Markets &amp; Economy</p>
              <p className="mt-1.5 font-serif text-[19px] font-semibold leading-[1.22] text-ink">A card headline in Newsreader</p>
              <p className="mt-1.5 text-[14px] text-ink-2">Summary text in Inter, with a citation<span className="cite-group"><span className="cite">1</span></span>.</p>
              <p className="mt-2 text-[12px] text-muted"><span className="font-mono">6</span> sources · <span className="font-mono">2h ago</span></p>
            </div>
          </Panel>
        ))}
      </div>

      <p className="mt-10 text-sm">
        <Link href="/" className="text-accent-ink underline underline-offset-2">Back to SignalDesk</Link>
      </p>
    </main>
  );
}
