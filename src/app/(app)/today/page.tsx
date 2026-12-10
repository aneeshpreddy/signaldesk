import Link from "next/link";
import { QuoteTile } from "@/components/market/Quote";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import Icon from "@/components/nav/Icon";
import SaveButton from "@/components/personal/SaveButton";
import { storyRef } from "@/components/cards";
import CoverImage from "@/components/ui/CoverImage";
import { Ago, headlineOf, StatusLabel, summaryOf } from "@/components/ui/Meta";
import { relatedByInstrument } from "@/lib/market/related";
import { getMarketSnapshot } from "@/lib/market/service";
import { getFeed, getQuickBriefs, getStatus, type Story } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Today’s Briefing — SignalDesk" };

interface Section {
  id: string;
  label: string;
  icon: string;
  href: string;
  blurb: string;
  /** Taxonomy nodes to draw from, in priority order. */
  nodes: string[];
}

const SECTIONS: Section[] = [
  { id: "global", label: "Global developments", icon: "globe", href: "/top-stories", blurb: "The most significant stories of the day, across every desk.", nodes: [] },
  { id: "geopolitics", label: "Geopolitics", icon: "globe", href: "/geopolitics", blurb: "Conflicts, diplomacy, sanctions and alliances.", nodes: ["geopolitics"] },
  { id: "markets", label: "Markets", icon: "chart", href: "/markets", blurb: "What moved, with the data behind it.", nodes: ["markets"] },
  {
    id: "economy",
    label: "Economic decisions",
    icon: "bank",
    href: "/economy",
    blurb: "Central banks, rates, budgets, trade and regulation.",
    nodes: ["economy/central-banks", "economy/interest-rates", "economy/fiscal-policy", "economy/trade", "economy/tax-regulation", "economy"],
  },
  { id: "tech-business", label: "Technology & business", icon: "chip", href: "/technology", blurb: "AI, chips, big tech, deals and companies.", nodes: ["technology", "business"] },
  { id: "india", label: "India", icon: "india", href: "/india", blurb: "Politics, policy, the economy and India’s neighbours.", nodes: ["india"] },
];

const firstSentence = (t: string) => (t.split(/(?<=[.!?])\s+/)[0] ?? t).trim();
const fmt = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

export default async function Today() {
  const [global, ...nodeFeeds] = await Promise.all([
    getFeed({ sort: "top", limit: 12, windowHours: 24 }),
    ...SECTIONS.flatMap((s) => s.nodes).map((n) => getFeed({ node: n, limit: 10, windowHours: 24 })),
  ]);
  const byNode = new Map(SECTIONS.flatMap((s) => s.nodes).map((n, i) => [n, nodeFeeds[i]]));

  // Specialised sections pick first (from their own primary filings), then Global takes the biggest of
  // what is left, so the same story never appears twice on the page.
  const used = new Set<number>();
  const take = (pool: Story[], n: number, prefer?: (s: Story) => boolean) => {
    const free = pool.filter((s) => !used.has(s.id));
    const ordered = prefer ? [...free.filter(prefer), ...free.filter((s) => !prefer(s))] : free;
    const out = ordered.slice(0, n);
    out.forEach((s) => used.add(s.id));
    return out;
  };
  const picks: Record<string, Story[]> = {};
  for (const sec of SECTIONS.slice(1)) {
    const pool = sec.nodes.flatMap((n) => byNode.get(n) ?? []);
    const roots = sec.nodes.map((n) => n.split("/")[0]);
    picks[sec.id] = take(pool, 3, (s) => roots.includes(s.primary_node?.split("/")[0] ?? ""));
  }
  picks.global = take(global, 3);

  const ids = Object.values(picks).flat().map((s) => s.id);
  const [briefs, status, snap] = await Promise.all([
    getQuickBriefs(ids),
    getStatus().catch(() => null),
    getMarketSnapshot().catch(() => null),
  ]);

  // Market connections: the priced instruments with the largest moves, each with coverage of that market.
  const movers = (snap?.quotes ?? [])
    .filter((q) => q.value != null && q.changePct != null)
    .sort((a, b) => Math.abs(b.changePct!) - Math.abs(a.changePct!))
    .slice(0, 4);
  const connections = movers.length ? await relatedByInstrument(movers.map((q) => q.id), 1).catch(() => ({}) as Record<string, never[]>) : {};

  const all = Object.values(picks).flat();
  const latest = all.reduce<string | null>((m, s) => (!m || s.last_item_at > m ? s.last_item_at : m), null);
  const compiled = new Date();
  const date = compiled.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const overview = SECTIONS.map((sec) => ({ sec, s: picks[sec.id]?.[0] })).filter((x): x is { sec: Section; s: Story } => !!x.s);

  return (
    <main className="mx-auto max-w-[1080px] px-4 pt-5 pb-10">
      <Breadcrumbs items={[{ label: "Today’s Briefing" }]} />
      <header className="pt-4 pb-6 border-b border-line">
        <p className="kicker text-accent-ink">{date}</p>
        <h1 className="mt-1 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04]">Today’s Briefing</h1>
        <p className="mt-2 text-[16px] text-ink-2 max-w-2xl">
          The day in six parts: global developments, geopolitics, markets, economic decisions, technology and business, and India. Each story is
          summarised from every outlet covering it.
        </p>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-muted">
          <div className="flex gap-1.5">
            <dt>Compiled</dt>
            <dd className="font-mono text-ink-2"><time dateTime={compiled.toISOString()}>{fmt(compiled)}</time></dd>
          </div>
          {latest && (
            <div className="flex gap-1.5">
              <dt>Latest report included</dt>
              <dd className="text-ink-2"><Ago iso={latest} /></dd>
            </div>
          )}
          {status?.lastRunAt && (
            <div className="flex gap-1.5">
              <dt>Sources last checked</dt>
              <dd className="text-ink-2"><Ago iso={status.lastRunAt} /></dd>
            </div>
          )}
          <div className="flex gap-1.5">
            <dt>Window</dt>
            <dd className="text-ink-2">last 24 hours</dd>
          </div>
        </dl>
        <nav aria-label="Jump to section" className="mt-4 scroll-x flex gap-2">
          {SECTIONS.filter((s) => picks[s.id]?.length).map((s) => (
            <a key={s.id} href={`#${s.id}`} className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3 text-[13px] rounded-full border border-line bg-card hover:border-ink-2">
              <Icon name={s.icon} size={15} className="text-accent-ink" /> {s.label}
            </a>
          ))}
        </nav>
      </header>

      {overview.length > 0 && (
        <section aria-labelledby="overview-h" className="mt-6 rounded-[4px] border border-line bg-card px-5 py-4">
          <h2 id="overview-h" className="kicker text-[12px] text-ink tracking-[0.1em]">The day at a glance</h2>
          <ul className="mt-3 space-y-2.5">
            {overview.map(({ sec, s }) => (
              <li key={sec.id} className="grid sm:grid-cols-[170px_minmax(0,1fr)] gap-x-4 text-[15px] leading-snug">
                <a href={`#${sec.id}`} className="font-semibold text-ink-2 hover:underline">{sec.label}</a>
                <span className="text-ink-2">
                  <Link href={`/story/${s.id}`} data-ev="open_story" data-story={s.id} data-from="today-overview" className="font-semibold text-ink hover:underline underline-offset-2">
                    {headlineOf(s)}.
                  </Link>{" "}
                  {firstSentence(briefs[s.id] ?? summaryOf(s))}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11.5px] text-muted">
            Compiled automatically from the leading story in each section; the sentence after each headline comes from that story’s summary.
          </p>
        </section>
      )}

      {SECTIONS.map((sec) => {
        const list = picks[sec.id] ?? [];
        if (!list.length && sec.id !== "markets") return null;
        return (
          <section key={sec.id} id={sec.id} aria-labelledby={`${sec.id}-h`} className="pt-9 scroll-mt-20">
            <div className="flex items-baseline justify-between border-t-2 border-rule pt-2 mb-1">
              <h2 id={`${sec.id}-h`} className="kicker text-[12px] text-ink tracking-[0.1em] inline-flex items-center gap-1.5">
                <Icon name={sec.icon} size={14} className="text-accent-ink" /> {sec.label}
              </h2>
              <Link href={sec.href} className="text-[13px] text-accent-ink hover:underline">Open {sec.id === "global" ? "top stories" : "desk"} →</Link>
            </div>
            <p className="text-[13px] text-muted mb-4">{sec.blurb}</p>

            {sec.id === "markets" && movers.length > 0 && (
              <div className="mb-6">
                <div className="grid gap-2 grid-cols-2 md:grid-cols-4">{movers.map((q) => <QuoteTile key={q.id} q={q} />)}</div>
                <ul className="mt-3 space-y-1.5 text-[13px]">
                  {movers.map((q) => {
                    const c = (connections as Record<string, { story: Story; terms: string[] }[]>)[q.id]?.[0];
                    return c ? (
                      <li key={q.id} className="text-ink-2">
                        <span className="font-semibold text-ink">{q.short}</span> — in the news:{" "}
                        <Link href={`/story/${c.story.id}`} className="underline underline-offset-2 hover:text-ink">{headlineOf(c.story)}</Link>
                      </li>
                    ) : null;
                  })}
                </ul>
                <p className="mt-2 text-[11.5px] text-muted">
                  Biggest moves among the instruments we can source, with coverage of the same market. Coverage is shown for context and is not
                  presented as the cause of a move. <Link href="/markets/snapshot" className="underline">Full market snapshot</Link>
                </p>
              </div>
            )}

            <ol className="space-y-6">
              {list.map((s) => (
                <li key={s.id} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
                  <article className="min-w-0">
                    <StatusLabel s={s} />
                    <h3 className="mt-1">
                      <Link href={`/story/${s.id}`} data-ev="open_story" data-story={s.id} data-from="today" className="hl font-serif text-[22px] leading-[1.2] font-semibold text-ink">
                        {headlineOf(s)}
                      </Link>
                    </h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{briefs[s.id] ?? summaryOf(s)}</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-[12px] text-muted">
                        <span className="font-mono">{s.source_count}</span> source{s.source_count === 1 ? "" : "s"} · first reported{" "}
                        <Ago iso={s.first_published_at} /> · <Ago iso={s.last_item_at} prefix="updated " />
                      </p>
                      <SaveButton story={storyRef(s)} className="-mr-2" />
                    </div>
                  </article>
                  <Link href={`/story/${s.id}`} tabIndex={-1} aria-hidden className="hidden sm:block self-start">
                    <CoverImage image={s.image} category={s.category} desk={s.primary_node} seed={s.id} ratio="3/2" compact sizes="200px" />
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </main>
  );
}
