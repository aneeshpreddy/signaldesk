import Link from "next/link";
import { EmptyState, SectionHead, TopicChips } from "@/components/blocks";
import FollowingStrip from "@/components/FollowingStrip";
import { CompactItem, FeatureCard, HeroStory, LatestItem, SourcesRankItem, StandardCard } from "@/components/cards";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import { getFeed, getTrending, type Story } from "@/lib/queries";
import { topicHref } from "@/lib/text";

// Top Stories: the ranked front page (importance and corroboration, decayed by age), formerly "/".

/* ------------------------------------------------------------------ front page */

export default async function TopStories() {
  const [top, latest, corroborated, trending, geo, mkts, econ, tech] = await Promise.all([
    getFeed({ sort: "top", limit: 28 }),
    getFeed({ sort: "latest", limit: 9 }),
    getFeed({ sort: "sources", limit: 5, windowHours: 24, multi: true }),
    getTrending(10),
    getFeed({ node: "geopolitics", limit: 12 }),
    getFeed({ node: "markets", limit: 12 }),
    getFeed({ node: "economy", limit: 12 }),
    getFeed({ node: "technology", limit: 12 }),
  ]);

  if (!top.length) {
    return (
      <main className="mx-auto max-w-[1240px] px-4 pt-8">
        <EmptyState title="The first sync is still running.">Stories appear here within a few minutes.</EmptyState>
      </main>
    );
  }

  // Lead: the highest-ranked of the top three that has a cover image (else simply the top story).
  const hero = top.slice(0, 3).find((s) => s.image) ?? top[0];
  const used = new Set<number>([hero.id]);
  const take = (from: Story[], n: number) => {
    const out: Story[] = [];
    for (const s of from) {
      if (out.length >= n) break;
      if (!used.has(s.id)) {
        out.push(s);
        used.add(s.id);
      }
    }
    return out;
  };
  const alsoLeading = take(top, 4);
  const features = take(top.filter((s) => s.image), 2);
  const grid = take(top, 10);
  const blocks = [
    { id: "geopolitics", title: "Geopolitics", stories: take(geo, 4) },
    { id: "markets", title: "Markets & Finance", stories: take(mkts, 4) },
    { id: "economy", title: "Economy & Policy", stories: take(econ, 4) },
    { id: "technology", title: "Technology & AI", stories: take(tech, 4) },
  ];

  return (
    <main className="mx-auto max-w-[1240px] px-4">
      <div className="pt-5"><Breadcrumbs items={[{ label: "Top Stories" }]} /></div>
      <h1 className="sr-only">Top Stories</h1>
      {/* Ribbon: trending topics (market prices are in the ticker above) */}
      <div className="border-b border-line py-2.5">
        <TopicChips topics={trending} />
      </div>
      {/* Lead */}
      <section aria-label="Lead story" className="pt-6 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px] gap-8">
        <HeroStory s={hero} />
        <aside aria-label="Also leading" className="xl:border-l xl:border-line xl:pl-6">
          <SectionHead title="Also leading" />
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
            {alsoLeading.map((s) => <CompactItem key={s.id} s={s} from="also-leading" />)}
          </div>
        </aside>
      </section>

      {/* Personal strip: client-only (reads local follows), so it sits below the lead story where its late
          arrival can't push the first screen down (layout shift). */}
      <FollowingStrip />

      {/* Body: top stories + rail */}
      <div className="mt-10 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-10">
        <section aria-label="Top stories" className="min-w-0">
          <SectionHead title="Top stories" href="/latest?sort=top" more="All top stories" />
          {features.length > 0 && (
            <div className="grid gap-8 md:grid-cols-2 pb-8 border-b border-line">
              {features.map((s) => <FeatureCard key={s.id} s={s} from="top-feature" />)}
            </div>
          )}
          <div className="grid md:grid-cols-2 md:gap-x-8">
            {grid.map((s, i) => (
              <div key={s.id} className="py-5 border-b border-line">
                <StandardCard s={s} from="top-grid" image={i % 3 !== 1} />
              </div>
            ))}
          </div>
        </section>

        <aside className="min-w-0 space-y-10">
          <section aria-label="Latest">
            <SectionHead title="Latest" href="/latest" more="All" />
            <ol className="border-l border-line ml-[3px]">
              {latest.map((s) => <LatestItem key={s.id} s={s} />)}
            </ol>
          </section>
          {corroborated.length > 0 && (
            <section aria-label="Most corroborated">
              <SectionHead title="Most corroborated" href="/latest?multi=1&sort=sources" more="All" />
              <ol>
                {corroborated.map((s, i) => <SourcesRankItem key={s.id} s={s} rank={i + 1} />)}
              </ol>
            </section>
          )}
          {trending.length > 0 && (
            <section aria-label="Trending topics">
              <SectionHead title="Trending topics" href="/trending" more="All trending" />
              <ul className="divide-y divide-line">
                {trending.slice(0, 6).map((t) => (
                  <li key={t.topic}>
                    <Link href={topicHref(t.topic)} data-ev="filter" data-value={`topic:${t.topic}`} className="group flex items-center justify-between gap-3 py-2.5">
                      <span className="font-medium text-ink group-hover:underline underline-offset-2">{t.topic}</span>
                      <span className="text-[12px] text-muted whitespace-nowrap">
                        <span className="font-mono">{t.stories}</span> stories
                        {t.stories > t.previous && <span className="text-up ml-1">↑{t.previous === 0 ? " new" : ` +${t.stories - t.previous}`}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      {/* Desk blocks */}
      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        {blocks.map((b) => <DeskBlock key={b.id} title={b.title} stories={b.stories} href={`/${b.id}`} />)}
      </div>
    </main>
  );
}

function DeskBlock({ title, stories, href: more }: { title: string; stories: Story[]; href: string }) {
  if (!stories.length) return null;
  const [first, ...rest] = stories;
  return (
    <section aria-label={title} className="min-w-0">
      <SectionHead title={title} href={more} more="Open section" />
      <div className="grid gap-6 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <FeatureCard s={first} from="desk-block" />
        <div className="space-y-5">
          {rest.map((s) => <CompactItem key={s.id} s={s} from="desk-block" thumb={false} />)}
        </div>
      </div>
    </section>
  );
}

