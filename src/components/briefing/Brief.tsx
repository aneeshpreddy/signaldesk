// SignalDesk Brief: Quick Brief / Full Story reading modes plus the numbered
// "Sources and further reading" list that the [n] citations point to.
import { Fragment, type ReactNode } from "react";
import { Ago } from "@/components/ui/Meta";
import { buildDossier, type DossierItem } from "@/lib/briefing/dossier";
import type { Briefing, BriefingSection } from "@/lib/briefing/types";
import type { Story, StoryItem } from "@/lib/queries";
import { domainOf } from "@/lib/text";
import ModeTabs from "./ModeTabs";

export interface SourceEntry {
  n: number | null; // null = arrived after the brief was written
  items: StoryItem[];
  isNew: boolean;
}

const fmtUTC = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false }) + " UTC";
const KIND: Record<StoryItem["kind"], string> = { press: "Article", x: "X post", bluesky: "Bluesky" };

/** Numbering for the sources list: the stored brief's numbering if there is one, else a fresh dossier. */
export function sourceEntries(items: StoryItem[], briefing: Briefing | null): SourceEntry[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  if (briefing) {
    const used = new Set<number>();
    const fresh = new Set(briefing.new_sources);
    const entries: SourceEntry[] = briefing.sources
      .map((s) => {
        const its = s.ids.map((id) => byId.get(id)).filter((x): x is StoryItem => !!x);
        its.forEach((i) => used.add(i.id));
        return { n: s.n, items: its, isNew: fresh.has(s.n) };
      })
      .filter((e) => e.items.length);
    const later = items.filter((i) => !used.has(i.id)).sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at));
    return [...entries, ...later.map((i) => ({ n: null, items: [i], isNew: false }))];
  }
  const d = buildDossier(items as DossierItem[]);
  return d.entries.map((e) => ({ n: e.n, items: e.items.map((i) => byId.get(i.id)!).filter(Boolean), isNew: false }));
}

/** Text with [n] markers turned into superscript links to the sources list. */
function Cited({ text, label }: { text: string; label: Map<number, string> }) {
  const parts = text.split(/(\s*\[\d+(?:,\s*\d+)*\])/g);
  return (
    <>
      {parts.map((p, i) => {
        const m = p.match(/\[(\d+(?:,\s*\d+)*)\]/);
        if (!m) return <Fragment key={i}>{p}</Fragment>;
        const nums = m[1].split(/,\s*/).map(Number);
        return (
          <sup key={i} className="cite-group">
            {nums.map((n, k) => (
              <Fragment key={n}>
                {k > 0 && <span aria-hidden className="cite-sep">,</span>}
                <a href={`#src-${n}`} className="cite" aria-label={`Source ${n}${label.get(n) ? `: ${label.get(n)}` : ""}`}>
                  {n}
                </a>
              </Fragment>
            ))}
          </sup>
        );
      })}
    </>
  );
}

function SectionBlock({ s, label }: { s: BriefingSection; label: Map<number, string> }) {
  const impact = s.key === "why_it_matters" || s.key === "global_impact";
  return (
    <section className={impact ? "border-l-[3px] border-accent pl-5" : ""}>
      <h3 className="font-serif text-[22px] sm:text-[24px] font-semibold leading-tight text-ink">{s.heading}</h3>
      {s.analysis && (
        <p className="mt-1.5 text-[12px] text-muted">
          <span className="kicker text-ink-2 mr-1">Analysis</span> Includes SignalDesk&rsquo;s interpretation alongside the cited reporting.
        </p>
      )}
      {s.basis === "context" && (
        <p className="mt-1.5 text-[12px] text-muted">
          <span className="kicker text-ink-2 mr-1">Context</span> General background from SignalDesk, not from the linked reports.
        </p>
      )}
      <div className="mt-3 space-y-4">
        {s.paragraphs.map((p, i) => (
          <p key={i} className="text-[17px] sm:text-[18px] leading-[1.7] text-ink">
            <Cited text={p} label={label} />
          </p>
        ))}
      </div>
    </section>
  );
}

function FullStory({ b, at, version, label }: { b: Briefing; at: string | null; version: number; label: Map<number, string> }) {
  const before = b.sections.filter((s) => ["bigger_picture", "background", "developments", "now"].includes(s.key));
  const impact = b.sections.filter((s) => ["why_it_matters", "global_impact"].includes(s.key));
  const next = b.sections.filter((s) => s.key === "whats_next");
  return (
    <div className="max-w-[68ch] space-y-9">
      {version > 1 && b.new_developments.length > 0 && (
        <aside className="border-l-[3px] border-developing bg-sunk/60 px-5 py-4" aria-label="New in this update">
          <p className="kicker text-ink">
            New in this update{at && <span className="font-normal normal-case tracking-normal text-muted"> · <Ago iso={at} /></span>}
          </p>
          <ul className="mt-2 space-y-1.5 text-[16px] leading-relaxed text-ink">
            {b.new_developments.map((d, i) => (
              <li key={i} className="grid grid-cols-[14px_minmax(0,1fr)] gap-2">
                <span aria-hidden className="mt-[10px] w-1.5 h-1.5 bg-developing" />
                <span><Cited text={d} label={label} /></span>
              </li>
            ))}
          </ul>
        </aside>
      )}

      {before.map((s) => <SectionBlock key={s.key} s={s} label={label} />)}

      {b.key_players.length > 0 && (
        <section>
          <h3 className="font-serif text-[22px] sm:text-[24px] font-semibold leading-tight text-ink">Key players</h3>
          <dl className="mt-3 divide-y divide-line border-y border-line">
            {b.key_players.map((p) => (
              <div key={p.name} className="py-3 grid gap-1 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)] sm:gap-5">
                <dt>
                  <span className="block font-semibold text-ink text-[16px]">{p.name}</span>
                  {p.role && <span className="block text-[13px] text-muted leading-snug">{p.role}</span>}
                </dt>
                <dd className="text-[16px] leading-relaxed text-ink-2">
                  <Cited text={p.position} label={label} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {impact.map((s) => <SectionBlock key={s.key} s={s} label={label} />)}
      {next.map((s) => <SectionBlock key={s.key} s={s} label={label} />)}

      {b.uncertainties.length > 0 && (
        <section className="border-l-[3px] border-dashed border-muted pl-5">
          <h3 className="kicker text-ink">What&rsquo;s still unclear</h3>
          <ul className="mt-2 space-y-2 text-[16px] leading-relaxed text-ink-2">
            {b.uncertainties.map((u, i) => (
              <li key={i}><Cited text={u} label={label} /></li>
            ))}
          </ul>
        </section>
      )}

      {b.takeaways.length > 0 && (
        <section className="border-t-2 border-rule bg-sunk/60 px-5 py-5">
          <h3 className="kicker text-ink">Key takeaways</h3>
          <ol className="mt-3 space-y-2.5">
            {b.takeaways.map((t, i) => (
              <li key={i} className="grid grid-cols-[22px_minmax(0,1fr)] gap-2 text-[16px] leading-relaxed text-ink">
                <span aria-hidden className="font-mono text-[13px] text-accent-ink pt-[3px]">{i + 1}</span>
                <span><Cited text={t} label={label} /></span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Provenance b={b} />
    </div>
  );
}

function Provenance({ b }: { b: Briefing }) {
  return (
    <p className="text-[13px] leading-relaxed text-muted">
      <span className="kicker text-ink-2 mr-1">How this was written</span>
      Machine-generated by SignalDesk from the headlines and publisher descriptions of {b.report_count} report{b.report_count === 1 ? "" : "s"}
      {b.entry_count < b.report_count && <> ({b.entry_count} after merging syndicated copies)</>} from {b.publisher_count} publisher
      {b.publisher_count === 1 ? "" : "s"}
      {b.entries_used < b.entry_count && <>; the {b.entries_used} most informative were used</>}. SignalDesk does not read full articles.
      Numbers in brackets link to the supporting source. It can contain mistakes: check the original reporting below.
    </p>
  );
}

function QuickBrief({ s, b, label }: { s: Story; b: Briefing | null; label: Map<number, string> }) {
  const facts = s.bullets ?? [];
  return (
    <div className="max-w-[68ch] space-y-6">
      {b ? (
        <p className="font-serif text-[18px] sm:text-[21px] leading-[1.6] text-ink">
          <Cited text={b.quick_brief} label={label} />
        </p>
      ) : (
        s.summary && <p className="font-serif text-[18px] sm:text-[21px] leading-[1.6] text-ink">{s.summary}</p>
      )}
      {facts.length > 0 && (
        <div>
          <h3 className="kicker text-muted">Key facts</h3>
          <ul className="mt-2 space-y-2">
            {facts.map((f, i) => (
              <li key={i} className="grid grid-cols-[14px_minmax(0,1fr)] gap-2 text-[16px] leading-relaxed text-ink-2">
                <span aria-hidden className="mt-[10px] w-1.5 h-1.5 bg-accent" />
                {f}
              </li>
            ))}
          </ul>
        </div>
      )}
      {s.impact && (
        <div className="border-l-[3px] border-accent pl-4">
          <h3 className="kicker text-accent-ink">{s.desk === "geo" ? "Main consequence" : "Why it matters"}</h3>
          <p className="mt-1 text-[16px] leading-relaxed text-ink">{s.impact}</p>
        </div>
      )}
      <p className="text-[14px]">
        <a href="#sources" className="text-accent-ink font-medium hover:underline underline-offset-2">Original sources ↓</a>
      </p>
    </div>
  );
}

function Pending({ s, thin, attempts }: { s: Story; thin: boolean; attempts: number }) {
  return (
    <div className="max-w-[68ch] space-y-5">
      <p className="text-[15px] text-ink-2 bg-sunk/60 border-l-[3px] border-muted px-4 py-3">
        {thin
          ? "This story rests on a single short report so far, which is not enough for a full story without guessing. SignalDesk writes one as soon as more outlets report it."
          : attempts >= 3
            ? "The full story could not be generated for this item. The short brief below is drawn from the same sources."
            : "The full story is being written from the latest reporting and appears within one update cycle (about 15 minutes). Here is the short brief meanwhile."}
      </p>
      {s.summary && <p className="text-[18px] leading-[1.7] text-ink">{s.summary}</p>}
      {(s.bullets ?? []).length > 0 && (
        <ul className="space-y-2">
          {s.bullets.map((f, i) => (
            <li key={i} className="grid grid-cols-[14px_minmax(0,1fr)] gap-2 text-[16px] leading-relaxed text-ink-2">
              <span aria-hidden className="mt-[10px] w-1.5 h-1.5 bg-accent" />
              {f}
            </li>
          ))}
        </ul>
      )}
      {s.impact && (
        <div className="border-l-[3px] border-accent pl-4">
          <h3 className="kicker text-accent-ink">{s.desk === "geo" ? "Market & institutional impact" : "Why it matters"}</h3>
          <p className="mt-1 text-[16px] leading-relaxed text-ink">{s.impact}</p>
        </div>
      )}
    </div>
  );
}

export function SignalDeskBrief({
  story,
  briefing,
  version,
  at,
  attempts,
  entries,
  publisherCount,
  thin,
}: {
  story: Story;
  briefing: Briefing | null;
  version: number;
  at: string | null;
  attempts: number;
  entries: SourceEntry[];
  publisherCount: number;
  thin: boolean;
}) {
  const label = new Map<number, string>();
  for (const e of entries) if (e.n) label.set(e.n, e.items[0].source_name);
  const updated = at ?? story.summarized_at;
  const meta: ReactNode = (
    <p className="mt-1 text-[13px] text-muted">
      <span className="font-mono text-ink-2">{story.item_count}</span> source report{story.item_count === 1 ? "" : "s"} ·{" "}
      <span className="font-mono text-ink-2">{publisherCount}</span> independent publisher{publisherCount === 1 ? "" : "s"}
      {updated && <> · updated <Ago iso={updated} /></>}
      {version > 1 && <> · version {version}</>}
    </p>
  );
  return (
    <section aria-labelledby="brief-h" className="mt-9" id="brief">
      <ModeTabs
        storyId={story.id}
        heading={<h2 id="brief-h" className="kicker text-ink">SignalDesk Brief</h2>}
        meta={meta}
        quick={<QuickBrief s={story} b={briefing} label={label} />}
        full={briefing ? <FullStory b={briefing} at={at} version={version} label={label} /> : <Pending s={story} thin={thin} attempts={attempts} />}
      />
    </section>
  );
}

const SOURCES_VISIBLE = 10;

function SourceRow({ e, storyId }: { e: SourceEntry; storyId: number }) {
  const lead = e.items[0];
  const also = e.items.slice(1);
  const dom = lead.kind === "press" ? domainOf(lead.url) : "";
  return (
    <li id={e.n ? `src-${e.n}` : undefined} className="scroll-mt-24 grid grid-cols-[34px_minmax(0,1fr)] gap-2 py-3 target:bg-accent-soft/40">
      <span className="font-mono text-[13px] text-muted pt-0.5">{e.n ?? "·"}</span>
      <div className="min-w-0">
        <p className="text-[13px] text-muted">
          <span className="font-semibold text-ink">{lead.source_name}</span>
          {dom && !dom.includes("news.google") && <> · {dom}</>} · {KIND[lead.kind]} ·{" "}
          <time dateTime={lead.published_at} className="font-mono">{fmtUTC(lead.published_at)}</time>
          {e.isNew && <span className="ml-2 kicker text-developing">New</span>}
        </p>
        <a
          href={lead.url}
          target="_blank"
          rel="noopener noreferrer"
          data-ev="outbound"
          data-story={storyId}
          data-kind={lead.kind}
          className="mt-0.5 inline-block text-[15px] leading-snug text-ink hover:underline underline-offset-2"
        >
          {lead.title} <span aria-hidden className="text-accent-ink">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {also.length > 0 && (
          <p className="mt-1 text-[12px] text-muted">
            Also carried by{" "}
            {also.map((a, i) => (
              <Fragment key={a.id}>
                {i > 0 && ", "}
                <a href={a.url} target="_blank" rel="noopener noreferrer" data-ev="outbound" data-story={storyId} data-kind={a.kind} className="underline underline-offset-2 hover:text-ink">
                  {a.source_name}
                </a>
              </Fragment>
            ))}
          </p>
        )}
      </div>
    </li>
  );
}

export function SourcesList({ entries, storyId, hasBrief }: { entries: SourceEntry[]; storyId: number; hasBrief: boolean }) {
  const numbered = entries.filter((e) => e.n !== null);
  const later = entries.filter((e) => e.n === null);
  const shown = numbered.slice(0, SOURCES_VISIBLE);
  const rest = numbered.slice(SOURCES_VISIBLE);
  return (
    <section aria-labelledby="sources-h" id="sources" className="mt-12 scroll-mt-16">
      <div className="border-t-2 border-rule pt-2 mb-1 flex items-baseline justify-between gap-3">
        <h2 id="sources-h" className="kicker text-[12px] text-ink tracking-[0.1em]">Sources and further reading</h2>
        <span className="text-[12px] text-muted">{numbered.length} report{numbered.length === 1 ? "" : "s"}, oldest first</span>
      </div>
      <p className="text-[13px] text-muted mb-2">
        {hasBrief ? "Numbered as cited in the brief. " : ""}Copies of the same report from different outlets are grouped.
      </p>
      <ol className="divide-y divide-line border-b border-line">
        {shown.map((e) => <SourceRow key={e.n} e={e} storyId={storyId} />)}
      </ol>
      {rest.length > 0 && (
        <details className="group/more" data-ev="expand_sources" data-story={storyId}>
          <summary className="cursor-pointer inline-flex items-center gap-1.5 min-h-11 text-[14px] font-medium text-accent-ink hover:underline underline-offset-2">
            <span aria-hidden className="inline-block transition-transform group-open/more:rotate-90">›</span>
            <span className="group-open/more:hidden">Show {rest.length} more reports</span>
            <span className="hidden group-open/more:inline">Show fewer</span>
          </summary>
          <ol className="divide-y divide-line border-b border-line">
            {rest.map((e) => <SourceRow key={e.n} e={e} storyId={storyId} />)}
          </ol>
        </details>
      )}
      {later.length > 0 && (
        <div className="mt-6">
          <h3 className="kicker text-muted">Reported after this brief was written · {later.length}</h3>
          <ol className="divide-y divide-line border-b border-line">
            {later.map((e) => <SourceRow key={e.items[0].id} e={e} storyId={storyId} />)}
          </ol>
        </div>
      )}
    </section>
  );
}
