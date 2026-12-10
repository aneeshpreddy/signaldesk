import Link from "next/link";
import type { Story } from "@/lib/queries";
import { nodeById, nodeShort } from "@/lib/taxonomy";
import SaveButton from "./personal/SaveButton";
import CoverImage from "./ui/CoverImage";
import { Ago, headlineOf, Kicker, MetaRow, SourceLine, StatusLabel, summaryOf } from "./ui/Meta";

// Card variants. Each carries the analytics hooks the tracker listens for
// (data-ev="open_story", data-story, data-from).

const storyHref = (s: Story) => `/story/${s.id}`;

/** What a saved / recently viewed entry stores about a story. */
export const storyRef = (s: Story) => {
  const n = nodeById(s.primary_node);
  return { id: s.id, title: headlineOf(s), section: n ? nodeShort(n) : s.category };
};

function Headline({ s, from, className }: { s: Story; from: string; className: string }) {
  return (
    <Link href={storyHref(s)} data-ev="open_story" data-story={s.id} data-from={from} className={`hl font-serif text-ink ${className}`}>
      {headlineOf(s)}
    </Link>
  );
}

function ImpactLine({ s, clamp = true }: { s: Story; clamp?: boolean }) {
  if (!s.impact) return null;
  return (
    <p className={`mt-3 text-[14px] leading-snug text-ink-2 border-l-2 border-accent pl-3 ${clamp ? "line-clamp-3" : ""}`}>
      <span className="kicker text-accent-ink mr-1.5">{s.desk === "geo" ? "Impact" : "Why it matters"}</span>
      {s.impact}
    </p>
  );
}

/** A. Lead story: editorial split on desktop, stacked on mobile. */
export function HeroStory({ s }: { s: Story }) {
  return (
    <article className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-5 lg:gap-7">
      <Link href={storyHref(s)} data-ev="open_story" data-story={s.id} data-from="hero" tabIndex={-1} aria-hidden className="block">
        <CoverImage image={s.image} category={s.category} desk={s.primary_node} seed={s.id} ratio="3/2" priority sizes="(min-width: 1024px) 760px, 100vw" />
      </Link>
      <div className="flex flex-col min-w-0">
        <Kicker s={s} />
        <h2 className="mt-2.5">
          <Headline s={s} from="hero" className="text-[30px] sm:text-[38px] lg:text-[42px] leading-[1.06] font-semibold tracking-[-0.01em]" />
        </h2>
        <p className="mt-3 text-[17px] leading-relaxed text-ink-2">{summaryOf(s)}</p>
        <ImpactLine s={s} clamp={false} />
        <div className="mt-auto pt-4">
          <SourceLine s={s} names={4} />
          <MetaRow s={s} className="mt-1" />
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              href={storyHref(s)}
              data-ev="open_story"
              data-story={s.id}
              data-from="hero-cta"
              className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-accent-ink hover:underline underline-offset-4"
            >
              Read the full brief and all {s.item_count} reports <span aria-hidden>→</span>
            </Link>
            <SaveButton story={storyRef(s)} variant="label" />
          </div>
        </div>
      </div>
    </article>
  );
}

/** B. Feature: image on top, headline, summary, impact. Used for the strongest stories below the hero. */
/** `priority`: the card's image is likely the largest thing above the fold, so load it eagerly. */
export function FeatureCard({ s, from = "feature", priority = false }: { s: Story; from?: string; priority?: boolean }) {
  return (
    <article className="min-w-0">
      <Link href={storyHref(s)} data-ev="open_story" data-story={s.id} data-from={from} tabIndex={-1} aria-hidden className="block">
        <CoverImage image={s.image} category={s.category} desk={s.primary_node} seed={s.id} ratio="16/9" priority={priority} sizes="(min-width: 1024px) 420px, 100vw" />
      </Link>
      <div className="mt-3">
        <Kicker s={s} />
        <h3 className="mt-1.5">
          <Headline s={s} from={from} className="text-[22px] leading-[1.18] font-semibold" />
        </h3>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-2 line-clamp-3">{summaryOf(s)}</p>
        <ImpactLine s={s} />
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <SourceLine s={s} className="min-w-0" />
          <SaveButton story={storyRef(s)} className="-mr-2" />
        </div>
      </div>
    </article>
  );
}

/** C. Standard: text-led, optional small image to the right. Varies rhythm in grids. */
export function StandardCard({ s, from = "grid", image = true, priority = false }: { s: Story; from?: string; image?: boolean; priority?: boolean }) {
  const withImg = image && s.image;
  return (
    <article className={`min-w-0 grid gap-4 ${withImg ? "grid-cols-[minmax(0,1fr)_112px] sm:grid-cols-[minmax(0,1fr)_148px]" : ""}`}>
      <div className="min-w-0">
        <Kicker s={s} />
        <h3 className="mt-1.5">
          <Headline s={s} from={from} className="text-[19px] leading-[1.22] font-semibold" />
        </h3>
        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2 line-clamp-2">{summaryOf(s)}</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <MetaRow s={s} className="min-w-0" />
          <SaveButton story={storyRef(s)} className="-mr-2" />
        </div>
      </div>
      {withImg && (
        <Link href={storyHref(s)} data-ev="open_story" data-story={s.id} data-from={from} tabIndex={-1} aria-hidden className="block self-start">
          <CoverImage image={s.image} category={s.category} desk={s.primary_node} seed={s.id} ratio="4/3" compact priority={priority} sizes="148px" />
        </Link>
      )}
    </article>
  );
}

/** D. Compact: thumbnail + headline for dense lists ("Also leading", desk blocks). */
export function CompactItem({ s, from = "list", thumb = true }: { s: Story; from?: string; thumb?: boolean }) {
  return (
    <article className={`min-w-0 grid gap-3 ${thumb ? "grid-cols-[72px_minmax(0,1fr)]" : ""}`}>
      {thumb && (
        <Link href={storyHref(s)} data-ev="open_story" data-story={s.id} data-from={from} tabIndex={-1} aria-hidden className="block">
          <CoverImage image={s.image} category={s.category} desk={s.primary_node} seed={s.id} ratio="1/1" compact sizes="72px" />
        </Link>
      )}
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <StatusLabel s={s} />
          <span className="kicker text-muted truncate">{nodeById(s.primary_node) ? nodeShort(nodeById(s.primary_node)!) : s.category}</span>
        </div>
        <h3 className="mt-1">
          <Headline s={s} from={from} className="text-[16px] leading-[1.25] font-semibold" />
        </h3>
        <p className="mt-1 text-[12px] text-muted">
          <Ago iso={s.last_item_at} /> · <span className="font-mono tabular-nums">{s.source_count}</span> source{s.source_count === 1 ? "" : "s"}
        </p>
      </div>
    </article>
  );
}

/** E. Ranked by corroboration: number of independent publishers is the headline metric. */
export function SourcesRankItem({ s, rank }: { s: Story; rank: number }) {
  return (
    <li className="grid grid-cols-[28px_minmax(0,1fr)] gap-2 py-3 border-t border-line first:border-t-0">
      <span className="font-serif text-[22px] leading-none text-muted tabular-nums">{rank}</span>
      <div className="min-w-0">
        <Headline s={s} from="corroborated" className="text-[15px] leading-[1.25] font-semibold" />
        <p className="mt-1 text-[12px] text-muted">
          <span className="font-semibold text-ink-2"><span className="font-mono">{s.source_count}</span> independent sources</span>
          {s.source_names.length > 0 && <> · {s.source_names.slice(0, 2).join(", ")}</>}
        </p>
      </div>
    </li>
  );
}

/** F. Latest: timeline entry for the live rail. */
export function LatestItem({ s }: { s: Story }) {
  return (
    <li className="relative pl-4 pb-3.5 last:pb-0">
      <span aria-hidden className={`absolute left-0 top-[7px] w-[7px] h-[7px] rounded-full ${s.is_breaking ? "bg-breaking" : "bg-line border border-muted/40"}`} />
      <p className="text-[12px] text-muted">
        <Ago iso={s.last_item_at} />
        {(s.primary_node || s.category) && <> · {nodeById(s.primary_node) ? nodeShort(nodeById(s.primary_node)!) : s.category}</>}
      </p>
      <Headline s={s} from="rail" className="text-[15px] leading-[1.28] font-medium" />
    </li>
  );
}
