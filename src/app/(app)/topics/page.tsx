import Link from "next/link";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import { getAllTopics } from "@/lib/queries";
import { topicHref } from "@/lib/text";

export const dynamic = "force-dynamic";
export const metadata = { title: "Topics — SignalDesk" };

export default async function Topics() {
  const topics = await getAllTopics(120);
  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-5">
      <Breadcrumbs items={[{ label: "Topics" }]} />
      <header className="pt-4 pb-6">
        <h1 className="font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04] text-ink">Topics</h1>
        <p className="mt-2 text-[16px] text-ink-2 max-w-2xl">People, places, companies and themes tagged on two or more stories in the last 36 hours.</p>
      </header>
      <ul className="flex flex-wrap gap-2">
        {topics.map((t) => (
          <li key={t.topic}>
            <Link href={topicHref(t.topic)} className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[14px] border border-line bg-card rounded-full text-ink hover:border-ink-2">
              {t.topic} <span className="font-mono text-[11px] text-muted">{t.n}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
