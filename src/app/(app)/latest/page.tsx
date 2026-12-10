import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, SectionHead, TopicChips } from "@/components/blocks";
import { FeatureCard, LatestItem, StandardCard } from "@/components/cards";
import { DESKS, type Desk } from "@/lib/config";
import { getFeed, getTrending, sectionFilter, type FeedFilter } from "@/lib/queries";
import { sectionBySlug } from "@/lib/sections";
import { TAXONOMY } from "@/lib/taxonomy";

export const dynamic = "force-dynamic";

type SP = { s?: string; topic?: string; q?: string; cat?: string; desk?: string; multi?: string; label?: string; sort?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const sp = await searchParams;
  const sec = sectionBySlug(sp.s);
  const t = sec?.label ?? sp.topic ?? (sp.q ? `Search: ${sp.q}` : sp.cat);
  return t ? { title: `${t} — SignalDesk` } : { title: "Latest — SignalDesk" };
}

function href(cur: SP, patch: Partial<SP>) {
  const next = { ...cur, ...patch };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/latest?${s}` : "/latest";
}

export default async function Home({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  // Only content filters switch views; unrelated params (e.g. ?theme=dark) keep the front page.
  const filtered = (["s", "topic", "q", "cat", "desk", "multi", "label"] as const).some((k) => sp[k]);
  return <FilteredView sp={sp} root={!filtered} />;
}

/* ------------------------------------------------------------------ filtered views */

function Chip({ on, to, children, value }: { on: boolean; to: string; children: React.ReactNode; value: string }) {
  return (
    <Link
      href={to}
      scroll={false}
      data-ev="filter"
      data-value={value}
      aria-current={on ? "true" : undefined}
      className={`shrink-0 inline-flex items-center h-9 px-3 text-[13px] border rounded-full whitespace-nowrap ${
        on ? "bg-ink text-paper border-ink font-medium" : "border-line bg-card text-ink-2 hover:border-ink-2"
      }`}
    >
      {children}
    </Link>
  );
}

async function FilteredView({ sp, root }: { sp: SP; root: boolean }) {
  const section = sectionBySlug(sp.s);
  const desk = sp.desk === "geo" || sp.desk === "tech" ? (sp.desk as Desk) : undefined;
  const label = sp.label === "breaking" || sp.label === "developing" ? sp.label : undefined;
  // /latest on its own is the chronological feed; filtered views default to top-ranked.
  const sort = sp.sort === "latest" || sp.sort === "sources" || sp.sort === "top" ? sp.sort : root ? "latest" : "top";
  const dflt = root ? "latest" : "top";
  const q = sp.q?.trim() || undefined;
  const filter: FeedFilter = {
    ...(section ? sectionFilter(section) : {}),
    ...(desk ? { desk } : {}),
    ...(sp.topic ? { topic: sp.topic } : {}),
    category: sp.cat,
    q,
    multi: sp.multi === "1",
    label,
    sort,
    limit: 40,
  };

  const [stories, trending, latest] = await Promise.all([getFeed(filter), getTrending(10), getFeed({ sort: "latest", limit: 6 })]);

  const title = section?.label ?? sp.topic ?? (q ? `“${q}”` : sp.cat ?? (desk ? DESKS[desk].label : label ? (label === "breaking" ? "Breaking" : "Developing") : root ? "Latest" : "All stories"));
  const kicker = section ? "Section" : sp.topic ? "Topic" : q ? "Search results" : sp.cat ? "Category" : desk ? "Desk" : root ? "Live feed" : "Stories";
  const blurb = section?.blurb ?? (desk ? DESKS[desk].blurb : root ? "Every story as it develops, newest activity first. Refreshed every 15 minutes." : undefined);
  const sectionCats = section ? [...new Set(section.rules.flatMap((r) => r.categories ?? (r.desk ? DESKS[r.desk].categories : [])))] : [];
  const categories = sectionCats.length ? sectionCats : desk ? DESKS[desk].categories : [];


  const [lead, ...rest] = stories;

  return (
    <main className="mx-auto max-w-[1240px] px-4">
      <div className="border-b border-line py-2.5">
        <TopicChips topics={trending} active={sp.topic} />
      </div>

      <header className="pt-7 pb-4">
        <p className="kicker text-accent-ink">{kicker}</p>
        <h1 className="mt-1 font-serif text-[34px] sm:text-[42px] font-bold tracking-[-0.015em] leading-[1.05]">{title}</h1>
        {blurb && <p className="mt-2 text-[16px] text-ink-2 max-w-2xl">{blurb}</p>}
        <p className="mt-2 text-[13px] text-muted" aria-live="polite">
          <span className="font-mono">{stories.length}</span> stor{stories.length === 1 ? "y" : "ies"} in the last 36 hours
        </p>
      </header>

      {/* Quick filters */}
      <div className="sticky top-14 z-20 -mx-4 px-4 bg-paper/95 backdrop-blur border-y border-line py-2">
        <div className="scroll-x flex items-center gap-2">
          <Chip on={sort === "top"} to={href(sp, { sort: dflt === "top" ? undefined : "top" })} value="sort:top">Top</Chip>
          <Chip on={sort === "latest"} to={href(sp, { sort: dflt === "latest" ? undefined : "latest" })} value="sort:latest">Latest</Chip>
          <Chip on={sort === "sources"} to={href(sp, { sort: "sources" })} value="sort:sources">Most sources</Chip>
          <span aria-hidden className="w-px h-5 bg-line mx-1 shrink-0" />
          <Chip on={sp.multi === "1"} to={href(sp, { multi: sp.multi === "1" ? undefined : "1" })} value="multi">Multi-source only</Chip>
          <Chip on={label === "breaking"} to={href(sp, { label: label === "breaking" ? undefined : "breaking" })} value="label:breaking">Breaking</Chip>
          <Chip on={label === "developing"} to={href(sp, { label: label === "developing" ? undefined : "developing" })} value="label:developing">Developing</Chip>
          {categories.length > 0 && <span aria-hidden className="w-px h-5 bg-line mx-1 shrink-0" />}
          {categories.map((c) => (
            <Chip key={c} on={sp.cat === c} to={href(sp, { cat: sp.cat === c ? undefined : c })} value={`cat:${c}`}>
              {c}
            </Chip>
          ))}
          <Link href="/latest" className="shrink-0 ml-auto pl-2 text-[13px] text-muted underline underline-offset-2 hover:text-ink">
            Clear all
          </Link>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-10">
        <section aria-label="Results" className="min-w-0">
          {!lead ? (
            <EmptyState title="No stories match these filters right now.">
              <p>
                Try{" "}
                <Link href={href(sp, { multi: undefined, label: undefined, cat: undefined })} className="text-accent-ink underline">
                  removing filters
                </Link>{" "}
                or browse <Link href="/browse" className="text-accent-ink underline">all topics</Link>.
              </p>
            </EmptyState>
          ) : (
            <>
              <div className="pb-8 border-b border-line">
                <FeatureCard s={lead} from="results-lead" priority />
              </div>
              <div className="grid md:grid-cols-2 md:gap-x-8">
                {rest.map((s) => (
                  <div key={s.id} className="py-5 border-b border-line">
                    <StandardCard s={s} from="results" />
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
        <aside className="min-w-0 space-y-10">
          <section aria-label="News desks">
            <SectionHead title="News desks" />
            <ul className="divide-y divide-line">
              {TAXONOMY.map((n) => (
                <li key={n.id}>
                  <Link href={`/${n.id}`} className="block py-2.5 hover:underline underline-offset-2 text-ink">
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section aria-label="Latest">
            <SectionHead title="Latest everywhere" href="/latest" more="All" />
            <ol className="border-l border-line ml-[3px]">
              {latest.map((s) => <LatestItem key={s.id} s={s} />)}
            </ol>
          </section>
        </aside>
      </div>
    </main>
  );
}
