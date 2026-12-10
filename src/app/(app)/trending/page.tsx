import Link from "next/link";
import { SectionHead } from "@/components/blocks";
import { CompactItem, SourcesRankItem } from "@/components/cards";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import FollowButton from "@/components/nav/FollowButton";
import { getFeed, getTrending, type Story } from "@/lib/queries";
import { topicHref } from "@/lib/text";

export const dynamic = "force-dynamic";
export const metadata = { title: "Trending — SignalDesk" };

export default async function Trending() {
  const [topics, corroborated] = await Promise.all([getTrending(12), getFeed({ sort: "sources", multi: true, windowHours: 24, limit: 8 })]);
  const feeds = await Promise.all(topics.map((t) => getFeed({ topic: t.topic, limit: 4 }).catch(() => [] as Story[])));
  const shown = new Set<number>();
  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-5">
      <Breadcrumbs items={[{ label: "Trending" }]} />
      <header className="pt-4 pb-6">
        <p className="kicker text-accent-ink">Discover</p>
        <h1 className="mt-1 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04]">Trending</h1>
        <p className="mt-2 text-[16px] text-ink-2 max-w-2xl">
          Topics ranked by how many stories carry them in the last 12 hours. ↑ means more coverage than the 12 hours before.
        </p>
      </header>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
        <ol className="min-w-0 grid gap-x-10 md:grid-cols-2">
          {topics.map((t, i) => {
            const stories = feeds[i].filter((s) => !shown.has(s.id)).slice(0, 3);
            stories.forEach((s) => shown.add(s.id));
            return (
              <li key={t.topic} className="py-5 border-t border-line">
                <div className="flex items-center gap-3">
                  <span className="font-serif text-[26px] leading-none text-muted tabular-nums w-8">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <Link href={topicHref(t.topic)} className="font-serif text-[21px] font-semibold text-ink hover:underline underline-offset-2">{t.topic}</Link>
                    <p className="text-[12px] text-muted">
                      <span className="font-mono">{t.stories}</span> stories · <span className="font-mono">{t.sources}</span> reports
                      {t.stories > t.previous && <span className="text-up ml-1">↑ {t.previous === 0 ? "new" : `+${t.stories - t.previous}`}</span>}
                    </p>
                  </div>
                  <FollowButton kind="topic" id={t.topic} label={t.topic} size="sm" />
                </div>
                <div className="mt-3 pl-11 space-y-4">
                  {stories.map((s) => <CompactItem key={s.id} s={s} from="trending" thumb={false} />)}
                </div>
              </li>
            );
          })}
        </ol>
        <aside className="min-w-0">
          <SectionHead title="Most corroborated · 24h" href="/latest?multi=1&sort=sources" more="All" />
          <ol>{corroborated.map((s, i) => <SourcesRankItem key={s.id} s={s} rank={i + 1} />)}</ol>
        </aside>
      </div>
    </main>
  );
}
