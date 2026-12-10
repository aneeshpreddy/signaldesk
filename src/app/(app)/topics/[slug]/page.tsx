import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState, SectionHead } from "@/components/blocks";
import { HeroStory, LatestItem, StandardCard } from "@/components/cards";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import FollowButton from "@/components/nav/FollowButton";
import { CountryList, FilterBar, parseSort, parseWindow, TopicList, WINDOWS } from "@/components/pages/shared";
import { db } from "@/lib/db";
import { getFeed, resolveTopic } from "@/lib/queries";
import { matchSections } from "@/lib/searchIndex";

export const dynamic = "force-dynamic";

type SP = { q?: string; sort?: string; window?: string; multi?: string };
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SP> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await resolveTopic((await params).slug);
  return t ? { title: `${t.name} — SignalDesk`, description: `Every SignalDesk story tagged ${t.name}.` } : {};
}

/** Topics and countries that co-occur with this topic. */
async function neighbours(variants: string[], hours: number) {
  const lower = variants.map((v) => v.toLowerCase());
  const [topics, countries] = await Promise.all([
    db().query(
      `select tag as topic, count(*)::int as n from clusters c, jsonb_array_elements_text(c.topics) tag
       where c.relevant and c.merged_into is null and c.last_item_at > now() - make_interval(hours => $2)
         and exists (select 1 from jsonb_array_elements_text(c.topics) t where lower(t) = any($1::text[]))
         and lower(tag) <> all($1::text[])
       group by tag order by n desc limit 10`,
      [lower, hours],
    ),
    db().query(
      `select sx.country, count(*)::int as n from story_countries sx join clusters c on c.id = sx.cluster_id
       where sx.score >= 3 and c.relevant and c.merged_into is null and c.last_item_at > now() - make_interval(hours => $2)
         and exists (select 1 from jsonb_array_elements_text(c.topics) t where lower(t) = any($1::text[]))
       group by sx.country order by n desc limit 8`,
      [lower, hours],
    ),
  ]);
  return { topics: topics as { topic: string; n: number }[], countries: countries as { country: string; n: number }[] };
}

export default async function TopicPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const t = await resolveTopic(slug);
  if (!t) notFound();
  const win = parseWindow(sp.window);
  const hours = WINDOWS[win].hours;
  const q = sp.q?.trim() || undefined;
  const filtering = !!(q || sp.sort || sp.multi);
  const [stories, latest, nb] = await Promise.all([
    getFeed({ topicsAny: t.variants, q, sort: parseSort(sp.sort), multi: sp.multi === "1", windowHours: hours, limit: 40 }),
    getFeed({ topicsAny: t.variants, sort: "latest", limit: 8, windowHours: hours }),
    neighbours(t.variants, hours),
  ]);
  const sections = matchSections(t.name, 3);
  const lead = filtering ? null : stories.slice(0, 3).find((s) => s.image) ?? stories[0];
  const rest = lead ? stories.filter((s) => s.id !== lead.id) : stories;

  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-5">
      <Breadcrumbs items={[{ label: "Topics", href: "/topics" }, { label: t.name }]} />
      <header className="pt-4 pb-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="min-w-0">
          <p className="kicker text-accent-ink">Topic</p>
          <h1 className="mt-1 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04] text-ink">{t.name}</h1>
          <p className="mt-2 text-[13px] text-muted">
            <span className="font-mono">{stories.length}</span> stor{stories.length === 1 ? "y" : "ies"} tagged {t.name} {WINDOWS[win].phrase}
            {sections.length > 0 && (
              <>
                {" "}· See also{" "}
                {sections.map((x, i) => (
                  <span key={x.id}>
                    {i > 0 && ", "}
                    <Link href={`/${x.id}`} className="text-accent-ink hover:underline">{x.path}</Link>
                  </span>
                ))}
              </>
            )}
          </p>
        </div>
        <FollowButton kind="topic" id={t.name} label={t.name} />
      </header>
      <FilterBar base={`/topics/${slug}`} cur={sp} placeholder={`Search within ${t.name}…`} />

      {!stories.length ? (
        <div className="mt-8">
          <EmptyState title={`No stories tagged ${t.name} ${WINDOWS[win].phrase}.`}>
            {win !== "7d" && <p>Try <Link href={`/topics/${slug}?window=7d`} className="text-accent-ink underline">the last 7 days</Link>.</p>}
          </EmptyState>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-10">
          <div className="min-w-0">
            {lead && <div className="pb-8 border-b border-line"><HeroStory s={lead} /></div>}
            <div className="grid md:grid-cols-2 md:gap-x-8">
              {rest.map((s) => (
                <div key={s.id} className="py-5 border-b border-line">
                  <StandardCard s={s} from="topic" />
                </div>
              ))}
            </div>
          </div>
          <aside className="min-w-0 space-y-10">
            <section aria-label="Latest">
              <SectionHead title="Latest" />
              <ol className="border-l border-line ml-[3px]">{latest.map((s) => <LatestItem key={s.id} s={s} />)}</ol>
            </section>
            <TopicList topics={nb.topics} title="Related topics" />
            <CountryList countries={nb.countries} title="Countries" />
          </aside>
        </div>
      )}
    </main>
  );
}
