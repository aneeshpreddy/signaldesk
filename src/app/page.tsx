import Link from "next/link";
import StatusBar from "@/components/StatusBar";
import StoryCard from "@/components/StoryCard";
import { DESKS, type Desk } from "@/lib/config";
import { getCategoryCounts, getFeed, getStatus } from "@/lib/queries";
import { timeAgo } from "@/lib/text";

export const dynamic = "force-dynamic";

type SP = { desk?: string; cat?: string; q?: string; multi?: string; sort?: string };

function href(cur: SP, patch: Partial<SP>) {
  const next = { ...cur, ...patch };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/?${s}` : "/";
}

function Pill({ active, href: h, children, value }: { active: boolean; href: string; children: React.ReactNode; value: string }) {
  return (
    <Link
      href={h}
      data-ev="filter"
      data-value={value}
      scroll={false}
      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-sm border transition-colors ${
        active ? "bg-ink text-paper border-ink" : "border-line text-ink-2 hover:border-ink-2"
      }`}
    >
      {children}
    </Link>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const desk = sp.desk === "geo" || sp.desk === "tech" ? (sp.desk as Desk) : undefined;
  const sort = sp.sort === "latest" ? "latest" : "top";
  const filters = { desk, category: sp.cat, q: sp.q?.trim() || undefined, multi: sp.multi === "1", sort } as const;

  const [stories, status, cats, latest] = await Promise.all([
    getFeed(filters),
    getStatus(),
    getCategoryCounts(desk),
    getFeed({ desk, sort: "latest", limit: 10 }),
  ]);

  const categories = desk ? DESKS[desk].categories : [...DESKS.geo.categories, ...DESKS.tech.categories];
  const [lead, ...rest] = stories;
  const filtered = Boolean(filters.category || filters.q || filters.multi);

  return (
    <main className="mx-auto max-w-6xl px-4 pt-5">
      <StatusBar st={status} />

      <section className="mt-5">
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight">
          {desk ? DESKS[desk].label : "Today’s signal"}
        </h1>
        <p className="mt-1 text-ink-2">
          {desk
            ? DESKS[desk].blurb
            : "Geopolitics, markets and AI — every story merged across X, Bluesky, wires and publishers, summarised with links to each source."}
        </p>
      </section>

      {/* Desk tabs + search */}
      <div className="mt-5 flex flex-col md:flex-row md:items-center gap-3 md:justify-between">
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 md:mx-0 md:px-0">
          <Pill active={!desk} href={href(sp, { desk: undefined, cat: undefined })} value="desk:all">All desks</Pill>
          <Pill active={desk === "geo"} href={href(sp, { desk: "geo", cat: undefined })} value="desk:geo">{DESKS.geo.label}</Pill>
          <Pill active={desk === "tech"} href={href(sp, { desk: "tech", cat: undefined })} value="desk:tech">{DESKS.tech.label}</Pill>
        </div>
        <form action="/" method="get" data-ev="search" className="flex gap-2 w-full md:w-80">
          {desk && <input type="hidden" name="desk" value={desk} />}
          <input
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Search stories, sources, @handles…"
            className="flex-1 min-w-0 bg-card border border-line rounded-lg px-3 py-2 text-sm outline-none focus:border-ink-2"
            aria-label="Search stories"
          />
          <button className="px-3 py-2 rounded-lg bg-ink text-paper text-sm">Search</button>
        </form>
      </div>

      {/* Category chips + toggles */}
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 md:mx-0 md:px-0 md:flex-wrap text-sm">
        {categories.map((c) => (
          <Link
            key={c}
            href={href(sp, { cat: sp.cat === c ? undefined : c })}
            data-ev="filter"
            data-value={`cat:${c}`}
            scroll={false}
            className={`whitespace-nowrap px-2.5 py-1 rounded-md border ${
              sp.cat === c ? "border-ink bg-line-2 text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {c} <span className="text-xs opacity-70">{cats[c] ?? 0}</span>
          </Link>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-ink-2 border-b border-line pb-3">
        <Link href={href(sp, { multi: filters.multi ? undefined : "1" })} data-ev="filter" data-value="multi" scroll={false} className="inline-flex items-center gap-2">
          <span className={`w-8 h-[18px] rounded-full relative transition-colors ${filters.multi ? "bg-ok" : "bg-line"}`}>
            <span className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-card transition-all ${filters.multi ? "left-4" : "left-0.5"}`} />
          </span>
          Multi-source only
        </Link>
        <span className="text-line">|</span>
        <span className="inline-flex gap-3">
          <Link href={href(sp, { sort: undefined })} data-ev="filter" data-value="sort:top" scroll={false} className={sort === "top" ? "font-semibold text-ink" : "hover:text-ink"}>Top</Link>
          <Link href={href(sp, { sort: "latest" })} data-ev="filter" data-value="sort:latest" scroll={false} className={sort === "latest" ? "font-semibold text-ink" : "hover:text-ink"}>Latest</Link>
        </span>
        {filtered && (
          <Link href={href({ desk: sp.desk }, {})} className="ml-auto text-muted underline underline-offset-2">Clear filters</Link>
        )}
      </div>

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-8">
        <div className="space-y-4 min-w-0">
          {filters.q && <p className="text-sm text-muted">{stories.length} result{stories.length === 1 ? "" : "s"} for “{filters.q}”</p>}
          {!lead && (
            <div className="bg-card border border-line rounded-xl p-8 text-center text-ink-2">
              {filtered
                ? "No stories match these filters right now."
                : "The first sync is still running. Stories appear here within a few minutes."}
            </div>
          )}
          {lead && <StoryCard s={lead} lead />}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            {rest.map((s) => <StoryCard key={s.id} s={s} />)}
          </div>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-20">
            <h2 className="text-xs uppercase tracking-wider text-muted font-semibold">Just in</h2>
            <ol className="mt-3 space-y-3 border-l border-line pl-4">
              {latest.map((s) => (
                <li key={s.id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 w-2 h-2 rounded-full bg-line border border-card" />
                  <p className="text-[11px] text-muted">{timeAgo(s.last_item_at)} · {s.source_count} source{s.source_count > 1 ? "s" : ""}</p>
                  <Link href={`/story/${s.id}`} data-ev="open_story" data-story={s.id} data-from="rail" className="text-sm leading-snug hover:underline underline-offset-2">
                    {s.headline || s.fallback_title}
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
    </main>
  );
}
