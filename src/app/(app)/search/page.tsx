import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/blocks";
import { StandardCard } from "@/components/cards";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import { FilterChip, parseSort, parseWindow, qs, WINDOWS, type WindowKey } from "@/components/pages/shared";
import { db } from "@/lib/db";
import { getFeed, getTrending } from "@/lib/queries";
import { matchCountries, matchSections } from "@/lib/searchIndex";
import { nodeById, TAXONOMY } from "@/lib/taxonomy";
import { topicHref } from "@/lib/text";

export const dynamic = "force-dynamic";

type SP = { q?: string; desk?: string; window?: string; sort?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const q = (await searchParams).q?.trim();
  return { title: q ? `Search: ${q} — SignalDesk` : "Search — SignalDesk", robots: { index: false } };
}

export default async function Search({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 80) ?? "";
  const desk = sp.desk && nodeById(sp.desk) && !sp.desk.includes("/") ? sp.desk : undefined;
  const win = parseWindow(sp.window, "7d");
  const sort = parseSort(sp.sort);
  const cur = { q: q || undefined, desk, window: sp.window, sort: sp.sort };

  if (q.length < 2) {
    const trending = await getTrending(12);
    return (
      <main className="mx-auto max-w-[1080px] px-4 pt-5">
        <Breadcrumbs items={[{ label: "Search" }]} />
        <h1 className="mt-4 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em]">Search</h1>
        <SearchForm q={q} />
        {trending.length > 0 && (
          <section aria-label="Trending searches" className="mt-8">
            <h2 className="kicker text-muted mb-3">Trending now</h2>
            <ul className="flex flex-wrap gap-2">
              {trending.map((t) => (
                <li key={t.topic}>
                  <Link href={`/search?q=${encodeURIComponent(t.topic)}`} className="inline-flex items-center h-9 px-3.5 text-[14px] border border-line bg-card rounded-full hover:border-ink-2">{t.topic}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    );
  }

  const sections = matchSections(q, 4);
  const countries = matchCountries(q, 3);
  const [stories, topics] = await Promise.all([
    getFeed({ q, node: desk, windowHours: WINDOWS[win].hours, sort, limit: 40 }),
    db().query(
      `select tag as topic, count(*)::int as n from clusters c, jsonb_array_elements_text(c.topics) tag
       where c.relevant and c.last_item_at > now() - interval '7 days' and tag ilike $1
       group by tag order by n desc limit 6`,
      [`%${q}%`],
    ) as unknown as Promise<{ topic: string; n: number }[]>,
  ]);

  return (
    <main className="mx-auto max-w-[1080px] px-4 pt-5">
      <Breadcrumbs items={[{ label: "Search", href: "/search" }, { label: `“${q}”` }]} />
      <h1 className="mt-4 font-serif text-[30px] sm:text-[38px] font-bold tracking-[-0.015em] leading-tight">
        Results for “{q}”
      </h1>
      <SearchForm q={q} />

      {(sections.length > 0 || countries.length > 0 || topics.length > 0) && (
        <section aria-label="Matching sections, countries and topics" className="mt-6 space-y-2.5">
          {sections.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="kicker text-muted w-20">Sections</span>
              {sections.map((x) => (
                <Link key={x.id} href={`/${x.id}`} className="inline-flex items-center h-9 px-3.5 text-[13px] rounded-full bg-accent-soft text-accent-ink font-semibold hover:underline">{x.path}</Link>
              ))}
            </div>
          )}
          {countries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="kicker text-muted w-20">Countries</span>
              {countries.map((c) => (
                <Link key={c.code} href={`/countries/${c.slug}`} className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[13px] rounded-full border border-line bg-card hover:border-ink-2">
                  <span aria-hidden>{c.flag}</span> {c.name}
                </Link>
              ))}
            </div>
          )}
          {topics.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="kicker text-muted w-20">Topics</span>
              {topics.map((t) => (
                <Link key={t.topic} href={topicHref(t.topic)} className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[13px] rounded-full border border-line bg-card hover:border-ink-2">
                  {t.topic} <span className="font-mono text-[11px] text-muted">{t.n}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="sticky top-14 z-20 -mx-4 px-4 mt-6 bg-paper/95 backdrop-blur border-y border-line py-2">
        <div className="scroll-x flex items-center gap-2">
          <FilterChip on={!desk} href={qs("/search", cur, { desk: undefined })} value="desk:all">All desks</FilterChip>
          {TAXONOMY.map((d) => (
            <FilterChip key={d.id} on={desk === d.id} href={qs("/search", cur, { desk: d.id })} value={`desk:${d.id}`}>{d.short ?? d.label}</FilterChip>
          ))}
          <span aria-hidden className="w-px h-5 bg-line mx-1 shrink-0" />
          {(Object.keys(WINDOWS) as WindowKey[]).map((w) => (
            <FilterChip key={w} on={win === w} href={qs("/search", cur, { window: w === "7d" ? undefined : w })} value={`window:${w}`}>{WINDOWS[w].label}</FilterChip>
          ))}
          <span aria-hidden className="w-px h-5 bg-line mx-1 shrink-0" />
          <FilterChip on={sort === "top"} href={qs("/search", cur, { sort: undefined })} value="sort:top">Relevance</FilterChip>
          <FilterChip on={sort === "latest"} href={qs("/search", cur, { sort: "latest" })} value="sort:latest">Newest</FilterChip>
        </div>
      </div>

      <p className="mt-4 text-[13px] text-muted" aria-live="polite">
        <span className="font-mono">{stories.length}</span> stor{stories.length === 1 ? "y" : "ies"} {WINDOWS[win].phrase}
        {desk && <> in {nodeById(desk)!.label}</>}
      </p>
      {stories.length === 0 ? (
        <div className="mt-4">
          <EmptyState title={`No stories match “${q}”.`}>
            <p>
              Check the spelling, try a broader term{win !== "7d" || desk ? <>, or <Link href={`/search?q=${encodeURIComponent(q)}`} className="text-accent-ink underline">remove filters</Link></> : ""}. You can
              also browse <Link href="/browse" className="text-accent-ink underline">all sections</Link>.
            </p>
          </EmptyState>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 md:gap-x-8">
          {stories.map((s, i) => (
            <div key={s.id} className="py-5 border-b border-line">
              <StandardCard s={s} from="search" priority={i < 6 && !!s.image && stories.slice(0, i).filter((x) => x.image).length < 2} />
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

function SearchForm({ q }: { q: string }) {
  return (
    <form action="/search" method="get" role="search" data-ev="search" className="mt-4 flex items-center gap-2 max-w-[640px]">
      <label htmlFor="search-page-q" className="sr-only">Search SignalDesk</label>
      <input
        id="search-page-q"
        name="q"
        defaultValue={q}
        placeholder="Search stories, sections, countries, companies, topics…"
        className="h-12 flex-1 min-w-0 rounded-md border border-line bg-card px-4 text-[16px] placeholder:text-muted focus:border-accent outline-none"
      />
      <button type="submit" className="h-12 px-5 rounded-md bg-ink text-paper font-semibold text-[15px]">Search</button>
      {q && (
        <Link href="/search" className="h-12 inline-flex items-center px-2 text-[14px] text-muted underline underline-offset-2 hover:text-ink">
          Clear
        </Link>
      )}
    </form>
  );
}
