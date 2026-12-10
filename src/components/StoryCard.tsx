import Link from "next/link";
import { DESKS } from "@/lib/config";
import type { Story, StoryItem } from "@/lib/queries";
import { domainOf, timeAgo } from "@/lib/text";

const KIND_LABEL: Record<StoryItem["kind"], string> = { x: "On X", bluesky: "On Bluesky", press: "Publishers" };

export function DeskTag({ desk }: { desk: Story["desk"] }) {
  const cls = desk === "geo" ? "text-geo bg-geo-soft" : "text-tech bg-tech-soft";
  return <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${cls}`}>{DESKS[desk].short}</span>;
}

function XGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.9-6.4L6.3 22H3.2l7.3-8.3L1 2h6.3l4.4 5.9L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20Z" />
    </svg>
  );
}

export function Badges({ s }: { s: Story }) {
  const press = s.items.filter((i) => i.kind !== "x").length;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
      <DeskTag desk={s.desk} />
      {s.category && <span className="px-1.5 py-0.5 rounded bg-line-2 text-ink-2">{s.category}</span>}
      {s.source_count >= 2 && (
        <span className="px-1.5 py-0.5 rounded bg-ok-soft text-ok font-medium">{s.source_count} sources</span>
      )}
      {s.origin === "x" && press > 0 && (
        <span className="px-1.5 py-0.5 rounded bg-x-soft text-x font-medium inline-flex items-center gap-1">
          <XGlyph className="w-2.5 h-2.5" /> Broke on X
        </span>
      )}
      {s.importance >= 4 && <span className="px-1.5 py-0.5 rounded bg-accent-soft text-accent font-medium">Major</span>}
      {!s.summarized_at && <span className="px-1.5 py-0.5 rounded bg-warn-soft text-warn">Summary pending</span>}
    </div>
  );
}

export function SourceList({ s, open = false }: { s: Story; open?: boolean }) {
  const groups = (["x", "bluesky", "press"] as const)
    .map((k) => [k, s.items.filter((i) => i.kind === k)] as const)
    .filter(([, v]) => v.length);
  return (
    <details className="group mt-3 border-t border-line-2 pt-2" data-ev="expand_sources" data-story={s.id} open={open}>
      <summary className="cursor-pointer select-none list-none text-xs text-muted hover:text-ink flex items-center gap-1 min-w-0">
        <span className="transition-transform group-open:rotate-90">›</span>
        <span className="shrink-0 whitespace-nowrap">Original sources ({s.items.length})</span>
        <span className="truncate min-w-0">· {[...new Set(s.items.map((i) => i.source_name))].slice(0, 4).join(", ")}
          {s.source_count > 4 ? "…" : ""}</span>
      </summary>
      <div className="mt-2 space-y-3">
        {groups.map(([k, items]) => (
          <div key={k}>
            <p className="text-[11px] uppercase tracking-wide text-muted mb-1">{KIND_LABEL[k]}</p>
            <ul className="space-y-1.5">
              {items.map((it) => (
                <li key={it.id} className="text-sm leading-snug">
                  <a
                    href={it.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-ev="outbound"
                    data-story={s.id}
                    data-kind={it.kind}
                    className="hover:underline underline-offset-2"
                  >
                    <span className="font-medium">{it.source_name}</span>
                    <span className="text-ink-2"> — {it.title}</span>
                  </a>
                  <span className="text-muted text-xs whitespace-nowrap">
                    {" "}· {timeAgo(it.published_at)}
                    {it.kind === "press" && domainOf(it.url) && !domainOf(it.url).includes("news.google") ? ` · ${domainOf(it.url)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}

export default function StoryCard({ s, lead = false }: { s: Story; lead?: boolean }) {
  const headline = s.headline || s.fallback_title;
  const summary = s.summary || s.fallback_snippet;
  return (
    <article className={`min-w-0 [overflow-wrap:anywhere] bg-card border border-line rounded-xl p-4 sm:p-5 ${lead ? "sm:p-6" : ""}`}>
      <Badges s={s} />
      <h2 className={`font-serif font-semibold tracking-tight mt-2 leading-snug ${lead ? "text-2xl sm:text-3xl" : "text-xl"}`}>
        <Link href={`/story/${s.id}`} data-ev="open_story" data-story={s.id} data-from="feed" className="hover:underline underline-offset-4 decoration-1">
          {headline}
        </Link>
      </h2>
      {summary && <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{summary}</p>}
      {s.bullets?.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm text-ink-2 list-disc pl-5 marker:text-muted">
          {s.bullets.map((b, i) => <li key={i}>{b}</li>)}
        </ul>
      )}
      {s.impact && (
        <p className="mt-3 text-sm border-l-2 border-accent pl-3 text-ink">
          <span className="font-semibold">{s.desk === "geo" ? "Market & institutional impact: " : "Why it matters: "}</span>
          {s.impact}
        </p>
      )}
      <p className="mt-3 text-xs text-muted">
        Updated {timeAgo(s.last_item_at)} · first reported {timeAgo(s.first_published_at)}
        {s.x_count > 0 ? ` · ${s.x_count} X post${s.x_count > 1 ? "s" : ""}` : ""}
      </p>
      <SourceList s={s} />
    </article>
  );
}
