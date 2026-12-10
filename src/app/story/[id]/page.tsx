import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badges, SourceList } from "@/components/StoryCard";
import { getRelated, getStory } from "@/lib/queries";
import { timeAgo } from "@/lib/text";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const s = Number.isFinite(Number(id)) ? await getStory(Number(id)) : null;
  if (!s) return { title: "Story not found — SignalDesk" };
  return { title: `${s.headline || s.fallback_title} — SignalDesk`, description: s.summary ?? undefined };
}

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isFinite(n)) notFound();
  const s = await getStory(n);
  if (!s) notFound();
  const related = await getRelated(s);

  const timeline = [...s.items].sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at));

  return (
    <main className="mx-auto max-w-3xl px-4 pt-6">
      <Link href={`/?desk=${s.desk}`} className="text-sm text-muted hover:text-ink">← Back to the desk</Link>
      <article className="mt-4">
        <Badges s={s} />
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight leading-tight mt-3">
          {s.headline || s.fallback_title}
        </h1>
        <p className="mt-2 text-sm text-muted">
          Synthesised from {s.item_count} report{s.item_count > 1 ? "s" : ""} by {s.source_count} source
          {s.source_count > 1 ? "s" : ""} · updated {timeAgo(s.last_item_at)} · first reported {timeAgo(s.first_published_at)}
        </p>
        {(s.summary || s.fallback_snippet) && (
          <p className="mt-5 text-lg leading-relaxed text-ink-2">{s.summary || s.fallback_snippet}</p>
        )}
        {s.bullets?.length > 0 && (
          <ul className="mt-4 space-y-1.5 list-disc pl-5 marker:text-muted text-ink-2">
            {s.bullets.map((b, i) => <li key={i}>{b}</li>)}
          </ul>
        )}
        {s.impact && (
          <div className="mt-6 rounded-lg bg-accent-soft p-4">
            <p className="text-xs uppercase tracking-wider font-semibold text-accent">
              {s.desk === "geo" ? "Market & institutional impact" : "Why it matters"}
            </p>
            <p className="mt-1 text-ink">{s.impact}</p>
          </div>
        )}

        <section className="mt-8">
          <h2 className="text-xs uppercase tracking-wider text-muted font-semibold">How the story developed</h2>
          <ol className="mt-3 border-l border-line pl-4 space-y-3">
            {timeline.map((it, i) => (
              <li key={it.id} className="relative">
                <span className={`absolute -left-[21px] top-1.5 w-2 h-2 rounded-full ${i === 0 ? "bg-accent" : "bg-line"}`} />
                <p className="text-xs text-muted">
                  {new Date(it.published_at).toUTCString().slice(5, 22)} UTC · {it.kind === "x" ? "X" : it.kind === "bluesky" ? "Bluesky" : "Article"}
                  {i === 0 ? " · first report" : ""}
                </p>
                <a href={it.url} target="_blank" rel="noopener noreferrer" data-ev="outbound" data-story={s.id} data-kind={it.kind} className="hover:underline underline-offset-2">
                  <span className="font-medium">{it.source_name}</span> — {it.title}
                </a>
                {it.snippet && it.snippet !== it.title && <p className="text-sm text-muted mt-0.5 line-clamp-2">{it.snippet}</p>}
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-6">
          <SourceList s={s} />
        </div>
      </article>

      {related.length > 0 && (
        <section className="mt-10 border-t border-line pt-6">
          <h2 className="text-xs uppercase tracking-wider text-muted font-semibold">More in {s.category}</h2>
          <ul className="mt-3 space-y-3">
            {related.map((r) => (
              <li key={r.id}>
                <Link href={`/story/${r.id}`} data-ev="open_story" data-story={r.id} data-from="related" className="font-serif text-lg hover:underline underline-offset-2">
                  {r.headline}
                </Link>
                <p className="text-xs text-muted">{timeAgo(r.last_item_at)} · {r.source_count} source{r.source_count === 1 ? "" : "s"}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
