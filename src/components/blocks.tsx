import Link from "next/link";
import type { TrendingTopic } from "@/lib/queries";
import { topicHref } from "@/lib/text";

/** Section heading with a heavy top rule, broadsheet-style. */
export function SectionHead({ title, href, more, id }: { title: string; href?: string; more?: string; id?: string }) {
  return (
    <div className="flex items-baseline justify-between border-t-2 border-rule pt-2 mb-4" id={id}>
      <h2 className="kicker text-[12px] text-ink tracking-[0.1em]">{title}</h2>
      {href && (
        <Link href={href} className="text-[13px] text-accent-ink hover:underline underline-offset-2">
          {more ?? "More"} →
        </Link>
      )}
    </div>
  );
}

/** Trending topics as chips. Counts are stories in the last 12h; arrow when coverage is growing. */
export function TopicChips({ topics, active }: { topics: TrendingTopic[]; active?: string }) {
  if (!topics.length) return null;
  return (
    <div className="flex items-center gap-3 min-w-0">
      <span className="kicker text-muted shrink-0">Trending</span>
      <ul className="scroll-x flex items-center gap-2 min-w-0 py-1">
        {topics.map((t) => {
          const on = active?.toLowerCase() === t.topic.toLowerCase();
          const growing = t.stories > t.previous;
          return (
            <li key={t.topic} className="shrink-0">
              <Link
                href={on ? "/latest" : topicHref(t.topic)}
                data-ev="filter"
                data-value={`topic:${t.topic}`}
                aria-current={on ? "true" : undefined}
                className={`inline-flex items-center gap-1.5 h-8 px-3 text-[13px] border rounded-full transition-colors ${
                  on ? "bg-ink text-paper border-ink" : "border-line bg-card text-ink-2 hover:border-ink-2 hover:text-ink"
                }`}
              >
                {t.topic}
                <span className={`font-mono text-[11px] ${on ? "opacity-80" : "text-muted"}`}>{t.stories}</span>
                {growing && <span aria-label="coverage growing" className={on ? "" : "text-up"}>↑</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="border border-dashed border-line px-6 py-12 text-center">
      <p className="font-serif text-[22px] text-ink">{title}</p>
      {children && <div className="mt-2 text-[15px] text-muted">{children}</div>}
    </div>
  );
}
