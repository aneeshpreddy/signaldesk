import Link from "next/link";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import Icon from "@/components/nav/Icon";
import { getAllTopics, getNodeCounts } from "@/lib/queries";
import { DESK_ICONS, TAXONOMY, type DeskId } from "@/lib/taxonomy";
import { topicHref } from "@/lib/text";

export const dynamic = "force-dynamic";
export const metadata = { title: "All sections and topics — SignalDesk" };

// The full directory: every desk, subcategory and live topic, with story counts.
export default async function Browse() {
  const [counts, topics] = await Promise.all([getNodeCounts(72), getAllTopics(80)]);
  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-5">
      <Breadcrumbs items={[{ label: "All sections" }]} />
      <header className="pt-4 pb-6">
        <p className="kicker text-accent-ink">Explore</p>
        <h1 className="mt-1 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04]">All sections &amp; topics</h1>
        <p className="mt-2 text-[16px] text-ink-2 max-w-2xl">Seven desks and their subcategories. Counts are stories from the last 3 days.</p>
      </header>

      <div className="grid gap-x-10 gap-y-10 md:grid-cols-2 xl:grid-cols-3">
        {TAXONOMY.map((d) => (
          <section key={d.id} aria-label={d.label} className="min-w-0">
            <Link href={`/${d.id}`} className="group flex items-center gap-2.5 border-t-2 border-rule pt-3">
              <Icon name={DESK_ICONS[d.id as DeskId]} className="text-accent-ink" />
              <h2 className="font-serif text-[21px] font-semibold text-ink group-hover:underline underline-offset-2">{d.label}</h2>
              <span className="ml-auto font-mono text-[12px] text-muted">{counts[d.id] ?? 0}</span>
            </Link>
            <p className="mt-1.5 text-[13px] text-muted">{d.description}</p>
            <ul className="mt-3 divide-y divide-line">
              {d.children?.map((c) => (
                <li key={c.id} className="py-2">
                  <Link href={`/${c.id}`} className={`flex items-center gap-2 text-[14px] hover:underline underline-offset-2 ${counts[c.id] ? "text-ink font-medium" : "text-muted"}`}>
                    <span className="flex-1">{c.label}</span>
                    <span className="font-mono text-[12px] text-muted">{counts[c.id] ?? 0}</span>
                  </Link>
                  {c.children && (
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {c.children.map((g) => (
                        <li key={g.id}>
                          <Link href={`/${g.id}`} className={`inline-flex items-center gap-1 h-7 px-2.5 text-[12px] rounded-full border border-line hover:border-ink-2 ${counts[g.id] ? "bg-card text-ink-2" : "text-muted"}`}>
                            {g.short ?? g.label} <span className="font-mono text-[10px] text-muted">{counts[g.id] ?? 0}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section id="topics" aria-label="Topics" className="mt-14 scroll-mt-20">
        <div className="flex items-baseline justify-between border-t-2 border-rule pt-2 mb-4">
          <h2 className="kicker text-[12px] text-ink tracking-[0.1em]">Topics in the news · last 36 hours</h2>
          <Link href="/countries" className="text-[13px] text-accent-ink hover:underline">Country Explorer →</Link>
        </div>
        <ul className="flex flex-wrap gap-2">
          {topics.map((t) => (
            <li key={t.topic}>
              <Link href={topicHref(t.topic)} data-ev="filter" data-value={`topic:${t.topic}`} className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[14px] border border-line rounded-full bg-card hover:border-ink-2">
                {t.topic} <span className="font-mono text-[11px] text-muted">{t.n}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
