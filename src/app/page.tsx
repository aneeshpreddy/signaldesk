import type { Metadata } from "next";
import Link from "next/link";
import ThemeToggle from "@/components/chrome/ThemeToggle";
import { LogoMark } from "@/components/brand/Logo";
import Orbits from "@/components/intro/Orbits";
import MarketTicker from "@/components/market/MarketTicker";
import Icon from "@/components/nav/Icon";
import CoverImage from "@/components/ui/CoverImage";
import { tickerData } from "@/lib/market/ticker";
import { getFeed, getNodeCounts, type Story } from "@/lib/queries";
import { DESK_ICONS, TAXONOMY, type DeskId, type TaxNode } from "@/lib/taxonomy";

// The introduction. A separate experience from the news application: no sidebar, no dashboard.
// Brand first, then the market pulse, then the seven desks. Choosing a desk enters the application
// (src/app/(app)/layout.tsx). Old filtered links ("/?s=…") are redirected in next.config.ts.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "SignalDesk — The world, in context.",
};

const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);

// Editorial layout of the seven desks on a 12-column grid: one lead, one second, three, then two wide.
const LAYOUT: Record<string, { span: string; ratio: "16/9" | "3/2" | "4/3"; subs: number; wide?: boolean }> = {
  geopolitics: { span: "lg:col-span-7", ratio: "16/9", subs: 6 },
  markets: { span: "lg:col-span-5", ratio: "4/3", subs: 5 },
  economy: { span: "lg:col-span-4", ratio: "3/2", subs: 4 },
  technology: { span: "lg:col-span-4", ratio: "3/2", subs: 4 },
  business: { span: "lg:col-span-4", ratio: "3/2", subs: 4 },
  india: { span: "lg:col-span-6", ratio: "4/3", subs: 5, wide: true },
  science: { span: "lg:col-span-6", ratio: "4/3", subs: 5, wide: true },
};

export default async function Introduction() {
  const [ticker, counts, ...feeds] = await Promise.all([
    safe(tickerData(), []),
    safe(getNodeCounts(24), {} as Record<string, number>),
    ...TAXONOMY.map((d) => safe(getFeed({ node: d.id, limit: 12, windowHours: 48 }), [] as Story[])),
  ]);

  // One distinct publisher photograph per desk, from a story filed primarily under that desk.
  const usedImages = new Set<string>();
  const desks = TAXONOMY.map((d, i) => {
    // Validated photos first (checked server-side: reachable, real image, large enough).
    const pool = feeds[i]
      .filter((s) => s.image && s.image.kind === "publisher" && !usedImages.has(s.image.url))
      .sort((a, b) => Number(b.image!.validated) - Number(a.image!.validated));
    const cover = pool.find((s) => s.primary_node?.split("/")[0] === d.id) ?? pool[0] ?? null;
    if (cover?.image) usedImages.add(cover.image.url);
    return { d, cover, count: counts[d.id] ?? 0 };
  });

  return (
    <div className="flex-1 bg-paper text-ink">
      {/* ---------------------------------------------------------------- hero */}
      <section aria-labelledby="intro-h" className="relative min-h-[100svh] flex flex-col overflow-hidden">
        <header className="relative z-10 flex items-center justify-between px-5 sm:px-8 h-16">
          <Link href="/" className="inline-flex items-center gap-2 text-ink" aria-label="SignalDesk">
            <LogoMark className="h-7 w-7" />
            <span className="font-serif text-[19px] font-bold tracking-[-0.02em]">
              Signal<span className="text-accent-ink">Desk</span>
            </span>
          </Link>
          <nav aria-label="Introduction" className="flex items-center gap-1 sm:gap-2">
            <a href="#coverage" className="h-10 px-4 inline-flex items-center rounded-full text-[14px] font-medium text-ink-2 hover:text-ink hover:bg-sunk">
              Explore
            </a>
            <ThemeToggle label={false} className="w-10 h-10 text-ink-2 hover:text-ink hover:bg-sunk rounded-full" />
          </nav>
        </header>

        <div id="main" className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-5 pb-24">
          <div className="relative grid place-items-center w-[min(92vw,560px)] aspect-square -my-[min(14vw,90px)]">
            <Orbits className="absolute inset-0 w-full h-full" />
            <LogoMark className="hero-mark relative h-[96px] w-[96px] sm:h-[124px] sm:w-[124px] text-ink" />
          </div>
          <h1 id="intro-h" className="intro-rise relative font-serif font-bold leading-[0.92] tracking-[-0.035em] text-[clamp(58px,13vw,168px)]">
            Signal<span className="text-accent-ink">Desk</span>
          </h1>
          <p className="intro-rise mt-4 sm:mt-5 font-serif italic text-[clamp(22px,3.2vw,34px)] text-ink-2 [animation-delay:120ms]">The world, in context.</p>
          <p className="intro-rise mt-3 max-w-[34ch] sm:max-w-none text-[15px] sm:text-[17px] text-muted [animation-delay:220ms]">
            Global developments. Financial intelligence. Deeper understanding.
          </p>
        </div>

        <a href="#pulse" className="relative z-10 mx-auto mb-7 flex flex-col items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] text-muted hover:text-ink">
          Scroll to explore
          <svg className="scroll-cue" viewBox="0 0 16 16" width="16" height="16" aria-hidden>
            <path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      </section>

      {/* ---------------------------------------------------------------- market pulse */}
      <section id="pulse" aria-labelledby="pulse-h" className="scroll-mt-4 pt-6 pb-16">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8 text-center">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.22em] text-accent-ink">Global market pulse</p>
          <h2 id="pulse-h" className="mt-2 font-serif text-[28px] sm:text-[36px] font-semibold tracking-[-0.015em]">The numbers behind the news</h2>
          <p className="mt-2 text-[14px] text-muted max-w-[60ch] mx-auto">
            Latest available values, each with its source, date and status. Benchmarks we are not licensed to republish are marked
            unavailable rather than estimated.
          </p>
        </div>
        <div className="mt-7">
          <MarketTicker items={ticker} variant="intro" />
        </div>
        <p className="mt-3 text-center text-[13px]">
          <Link href="/markets/snapshot" className="text-accent-ink font-medium hover:underline underline-offset-4">
            Open the market snapshot <span aria-hidden>→</span>
          </Link>
        </p>
      </section>

      {/* ---------------------------------------------------------------- coverage */}
      <section id="coverage" aria-labelledby="coverage-h" className="scroll-mt-4 pb-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="text-center">
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.22em] text-accent-ink">Explore our coverage</p>
            <h2 id="coverage-h" className="mt-2 font-serif text-[32px] sm:text-[44px] font-semibold tracking-[-0.02em] leading-[1.05]">Choose where to begin.</h2>
            <p className="mt-3 text-[15px] text-muted max-w-[58ch] mx-auto">
              Seven desks. Every story merges the reporting of many outlets into one cited briefing, with every original source a click away.
            </p>
          </div>

          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-12">
            {desks.map(({ d, cover, count }, i) => (
              <DeskCard key={d.id} d={d} cover={cover} count={count} index={i} />
            ))}
          </ul>

          <nav aria-label="Other ways in" className="mt-14 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-[14px]">
            <span className="text-muted">Or start with</span>
            <Link href="/top-stories" className="font-semibold text-ink hover:text-accent-ink">Top stories →</Link>
            <Link href="/latest" className="font-semibold text-ink hover:text-accent-ink">Latest →</Link>
            <Link href="/today" className="font-semibold text-ink hover:text-accent-ink">Today’s briefing →</Link>
          </nav>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8 py-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-[13px] text-muted">
          <span className="inline-flex items-center gap-2 text-ink">
            <LogoMark className="h-5 w-5" />
            <span className="font-serif font-bold">SignalDesk</span>
          </span>
          <Link href="/about" className="hover:text-ink">How it works</Link>
          <Link href="/about#sources" className="hover:text-ink">Sources</Link>
          <Link href="/about#briefings" className="hover:text-ink">AI briefings</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          <Link href="/brand" className="hover:text-ink">Brand</Link>
          <span className="sm:ml-auto">Headlines and images belong to their publishers; every story links to the original reporting.</span>
        </div>
      </footer>
    </div>
  );
}

function DeskCard({ d, cover, count, index }: { d: TaxNode; cover: Story | null; count: number; index: number }) {
  const L = LAYOUT[d.id] ?? { span: "lg:col-span-4", ratio: "3/2" as const, subs: 4 };
  const subs = (d.children ?? []).slice(0, L.subs);
  const more = (d.children?.length ?? 0) - subs.length;
  const href = `/${d.id}`;
  return (
    <li className={`min-w-0 ${L.span} ${index === 0 ? "sm:col-span-2" : ""} ${L.wide ? "sm:col-span-2 lg:col-span-6" : ""}`}>
      <article
        className={`group relative h-full rounded-[6px] border border-line bg-card overflow-hidden transition-colors hover:border-accent-line focus-within:border-accent-line ${
          L.wide ? "md:grid md:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]" : "flex flex-col"
        }`}
      >
        <div className="relative overflow-hidden md:h-full">
          <div className="h-full transition-transform duration-500 motion-safe:group-hover:scale-[1.02]">
            <CoverImage
              image={cover?.image ?? null}
              category={cover?.category ?? null}
              desk={d.id}
              seed={cover?.id ?? index + 1}
              ratio={L.ratio}
              compact
              className={L.wide ? "md:h-full md:aspect-auto! md:min-h-[260px]" : ""}
              sizes={index === 0 ? "(min-width: 1024px) 700px, 100vw" : "(min-width: 1024px) 420px, 100vw"}
              alt=""
            />
          </div>
        </div>
        <div className="flex flex-col flex-1 p-5 sm:p-6">
          <p className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.18em] text-muted">
            <Icon name={DESK_ICONS[d.id as DeskId]} size={14} className="text-accent" />
            <span className="font-mono tracking-normal">{String(index + 1).padStart(2, "0")}</span>
          </p>
          <h3 className="mt-2 font-serif font-semibold tracking-[-0.01em] leading-[1.1] text-[24px] sm:text-[26px]">
            {/* Stretched link: the whole card opens the desk; subcategory links sit above it. */}
            <Link href={href} data-ev="filter" data-value={`node:${d.id}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-focus-within:underline underline-offset-4">
              {d.label}
            </Link>
          </h3>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{d.description}</p>
          {subs.length > 0 && (
            <ul className="relative z-10 mt-4 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] text-muted" aria-label={`${d.short ?? d.label} sections`}>
              {subs.map((x) => (
                <li key={x.id}>
                  <Link href={`/${x.id}`} data-ev="filter" data-value={`node:${x.id}`} className="hover:text-ink underline decoration-line underline-offset-4 hover:decoration-ink-2">
                    {x.short ?? x.label}
                  </Link>
                </li>
              ))}
              {more > 0 && <li>+{more} more</li>}
            </ul>
          )}
          <div className="mt-auto pt-5 flex items-center justify-between text-[13px]">
            <span className="text-muted">
              {count > 0 ? (
                <>
                  <span className="font-mono tabular-nums text-ink-2">{count}</span> {count === 1 ? "story" : "stories"} in the last 24 h
                </>
              ) : (
                "Updated every 15 minutes"
              )}
            </span>
            <span aria-hidden className="font-semibold text-accent-ink transition-transform group-hover:translate-x-0.5">Enter →</span>
          </div>
          {cover?.image && (
            <p className="mt-2 text-[11px] text-muted truncate">
              Photo: {cover.image.credit}, from today’s coverage
            </p>
          )}
        </div>
      </article>
    </li>
  );
}
