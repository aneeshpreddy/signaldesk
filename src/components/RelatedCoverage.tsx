import Link from "next/link";
import CoverImage from "@/components/ui/CoverImage";
import { Ago, headlineOf } from "@/components/ui/Meta";
import type { RelatedItem } from "@/lib/related";

// Related Coverage on the story page. Two clearly separated groups: stories that share specific
// people, places or organisations with this one, and possible implications in other areas.

function Item({ r }: { r: RelatedItem }) {
  const s = r.story;
  return (
    <li className="min-w-0 grid grid-cols-[minmax(0,1fr)_88px] sm:grid-cols-[minmax(0,1fr)_120px] gap-4 py-4 border-t border-line first:border-t-0">
      <div className="min-w-0">
        {r.where && (
          r.whereHref ? (
            <Link href={r.whereHref} className="kicker text-accent-ink hover:underline underline-offset-2">{r.where}</Link>
          ) : (
            <span className="kicker text-accent-ink">{r.where}</span>
          )
        )}
        <h3 className="mt-1">
          <Link href={`/story/${s.id}`} data-ev="open_story" data-story={s.id} data-from={`related-${r.kind}`} className="hl font-serif text-[17px] leading-[1.25] font-semibold text-ink">
            {headlineOf(s)}
          </Link>
        </h3>
        <p className={`mt-1.5 text-[13px] leading-snug ${r.kind === "connected" ? "text-ink-2" : "text-ink-2 italic"}`}>
          <span className="not-italic font-semibold">{r.kind === "connected" ? "Related because: " : "Possible implication: "}</span>
          {r.reason}
        </p>
        <p className="mt-1.5 text-[12px] text-muted">
          <Ago iso={s.last_item_at} prefix="Updated " /> · <span className="font-mono">{s.source_count}</span> source{s.source_count === 1 ? "" : "s"}
        </p>
      </div>
      <Link href={`/story/${s.id}`} tabIndex={-1} aria-hidden className="block self-start">
        <CoverImage image={s.image} category={s.category} desk={s.primary_node} seed={s.id} ratio="4/3" compact sizes="120px" />
      </Link>
    </li>
  );
}

export default function RelatedCoverage({ items }: { items: RelatedItem[] }) {
  const connected = items.filter((r) => r.kind === "connected");
  const implications = items.filter((r) => r.kind === "implication");
  if (!items.length) return null;
  return (
    <section id="related" aria-labelledby="related-h" className="mt-12 scroll-mt-20">
      <div className="border-t-2 border-rule pt-2.5">
        <h2 id="related-h" className="kicker text-[12px] text-ink tracking-[0.1em]">Related coverage</h2>
        <p className="mt-1 text-[13px] text-muted">How this connects to other desks. Links are computed from the people, places and organisations each story names.</p>
      </div>
      {connected.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[14px] font-semibold text-ink">Directly connected</h3>
          <ul>{connected.map((r) => <Item key={r.story.id} r={r} />)}</ul>
        </div>
      )}
      {implications.length > 0 && (
        <div className="mt-6 rounded-[4px] border border-dashed border-line p-4 bg-card/40">
          <h3 className="text-[14px] font-semibold text-ink">Potential implications</h3>
          <p className="mt-0.5 text-[12px] text-muted">General relationships between these areas, not a reported link between the two stories.</p>
          <ul className="mt-1">{implications.map((r) => <Item key={r.story.id} r={r} />)}</ul>
        </div>
      )}
    </section>
  );
}
