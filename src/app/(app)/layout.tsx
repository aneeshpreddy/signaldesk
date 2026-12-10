import Link from "next/link";
import MobileTabBar from "@/components/chrome/MobileTabBar";
import SearchBox from "@/components/chrome/SearchBox";
import ThemeToggle from "@/components/chrome/ThemeToggle";
import MarketTicker from "@/components/market/MarketTicker";
import NavDrawer, { MenuButton } from "@/components/nav/NavDrawer";
import Sidebar from "@/components/nav/Sidebar";
import { Logo } from "@/components/brand/Logo";
import { tickerData } from "@/lib/market/ticker";
import { getNodeCounts, getStatus, getTrending, type SiteStatus } from "@/lib/queries";
import { TAXONOMY } from "@/lib/taxonomy";
import { minutesSince, timeAgo } from "@/lib/text";

// The news application shell: compact header (logo back to the introduction, search, status,
// theme), the market ticker, a collapsible sidebar for every desk and tool, and the footer.
// The introduction page at "/" deliberately has none of this.

// Pipeline status and counts are live on every page, so nothing here is prerendered.
export const dynamic = "force-dynamic";

const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);

/** Small pipeline-health indicator for the header (the old navy utility bar, condensed). */
function SyncStatus({ st }: { st: SiteStatus | null }) {
  if (!st?.lastRunAt) return null;
  const healthy = minutesSince(st.lastRunAt) <= 25;
  return (
    <span
      role="status"
      className="hidden md:inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-line text-[12px] text-muted whitespace-nowrap"
      title={`${st.items24h.toLocaleString()} reports from ${st.sources24h} sources merged into ${st.stories24h} stories in the last 24 hours. Refreshed every 15 minutes.`}
    >
      {healthy ? <span className="live-dot" aria-hidden /> : <span aria-hidden className="w-[7px] h-[7px] rounded-full bg-warn" />}
      <span className="font-medium text-ink-2">{healthy ? "Live" : "Delayed"}</span>
      <span>
        · synced <time dateTime={st.lastRunAt} className="font-mono">{timeAgo(st.lastRunAt)}</time>
      </span>
    </span>
  );
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [st, counts, trending, ticker] = await Promise.all([
    safe(getStatus(), null as SiteStatus | null),
    safe(getNodeCounts(24), {} as Record<string, number>),
    safe(getTrending(6), []),
    safe(tickerData(), []),
  ]);
  return (
    <>
      <header className="sticky top-0 z-40 bg-paper/95 backdrop-blur border-b border-line">
        <div className="px-4 h-14 flex items-center gap-3 lg:gap-4">
          <MenuButton />
          <Link href="/" className="shrink-0 text-ink" aria-label="SignalDesk — introduction" data-ev="nav">
            <Logo size="sm" />
          </Link>
          <SyncStatus st={st} />
          <div className="ml-auto flex items-center gap-1 md:gap-2">
            <SearchBox trending={trending.map((t) => t.topic)} />
            <ThemeToggle label={false} className="w-10 h-10 text-ink-2 hover:text-ink hover:bg-sunk rounded-full" />
          </div>
        </div>
      </header>
      <div className="flex-1 flex items-start">
        <Sidebar counts={counts} />
        <div className="flex-1 min-w-0 flex flex-col self-stretch">
          <MarketTicker items={ticker} />
          <div id="main" className="flex-1">{children}</div>
        <footer className="border-t-2 border-rule mt-16 bg-paper">
          <div className="mx-auto max-w-[1240px] px-4 py-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr] text-[13px] text-muted">
            <div className="sm:col-span-2 lg:col-span-1">
              <Link href="/" className="text-ink inline-block" aria-label="SignalDesk — home">
                <Logo size="sm" />
              </Link>
              <p className="mt-3 max-w-sm leading-relaxed">
                The world, in context. An automated news desk for geopolitics, markets, the economy, technology and business,
                refreshed every 15 minutes.
              </p>
              <p className="mt-3 max-w-sm leading-relaxed">
                <span className="font-semibold text-ink-2">AI disclosure.</span> Briefings are written by a language model
                from the reports listed under each story, checked by code for citations and figures, and can still contain
                mistakes. <Link href="/about#briefings" className="underline underline-offset-2 hover:text-ink">How briefings work</Link>
              </p>
            </div>
            <nav aria-label="Coverage">
              <p className="kicker text-ink mb-2.5">Coverage</p>
              <ul className="space-y-1.5">
                {TAXONOMY.map((c) => (
                  <li key={c.id}><Link href={`/${c.id}`} className="hover:text-ink">{c.label}</Link></li>
                ))}
              </ul>
            </nav>
            <nav aria-label="Read">
              <p className="kicker text-ink mb-2.5">Read</p>
              <ul className="space-y-1.5">
                <li><Link href="/" className="hover:text-ink">Introduction</Link></li>
                <li><Link href="/top-stories" className="hover:text-ink">Top stories</Link></li>
                <li><Link href="/latest" className="hover:text-ink">Latest</Link></li>
                <li><Link href="/trending" className="hover:text-ink">Trending</Link></li>
                <li><Link href="/today" className="hover:text-ink">Today’s briefing</Link></li>
                <li><Link href="/countries" className="hover:text-ink">Country explorer</Link></li>
                <li><Link href="/markets/snapshot" className="hover:text-ink">Market snapshot</Link></li>
                <li><Link href="/following" className="hover:text-ink">Following</Link></li>
                <li><Link href="/saved" className="hover:text-ink">Saved stories</Link></li>
                <li><Link href="/preferences" className="hover:text-ink">Preferences</Link></li>
                <li><Link href="/browse" className="hover:text-ink">All topics</Link></li>
              </ul>
            </nav>
            <nav aria-label="About SignalDesk">
              <p className="kicker text-ink mb-2.5">About</p>
              <ul className="space-y-1.5">
                <li><Link href="/about" className="hover:text-ink">How SignalDesk works</Link></li>
                <li><Link href="/about#sources" className="hover:text-ink">Sources &amp; attribution</Link></li>
                <li><Link href="/about#briefings" className="hover:text-ink">AI briefings</Link></li>
                <li><Link href="/about#labels" className="hover:text-ink">What “Breaking” means</Link></li>
                <li><Link href="/about#images" className="hover:text-ink">Image policy</Link></li>
                <li><Link href="/privacy" className="hover:text-ink">Privacy</Link></li>
                <li><Link href="/brand" className="hover:text-ink">Brand &amp; design system</Link></li>
              </ul>
            </nav>
          </div>
          <div className="border-t border-line">
            <p className="mx-auto max-w-[1240px] px-4 py-4 text-[12px] text-muted">
              Headlines, excerpts and images belong to their publishers; every story links to the original reporting.
            </p>
          </div>
        </footer>
        </div>
      </div>
      <NavDrawer counts={counts} />
      <MobileTabBar />
    </>
  );
}
