import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { SignalDeskBrief, SourcesList, sourceEntries } from "@/components/briefing/Brief";
import { SectionHead } from "@/components/blocks";
import { CompactItem, storyRef } from "@/components/cards";
import RecordView from "@/components/personal/RecordView";
import SaveButton from "@/components/personal/SaveButton";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import FollowButton from "@/components/nav/FollowButton";
import { SetActiveNode } from "@/components/nav/activeNode";
import RelatedCoverage from "@/components/RelatedCoverage";
import MarketPanel from "@/components/market/MarketPanel";
import { instrumentsForStory } from "@/lib/market/related";
import { countryByCode, countryHref, flag } from "@/lib/countries";
import { getRelatedCoverage } from "@/lib/related";
import { ancestry, nodeById, nodeShort } from "@/lib/taxonomy";
import { topicHref } from "@/lib/text";
import CoverImage from "@/components/ui/CoverImage";
import { Ago, headlineOf, Kicker, summaryOf } from "@/components/ui/Meta";
import { buildDossier, type DossierItem } from "@/lib/briefing/dossier";
import { getBriefing, getFeed, getStory, getStoryTaxonomy } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const s = Number.isFinite(Number(id)) ? await getStory(Number(id)) : null;
  if (!s) return { title: "Story not found — SignalDesk" };
  return {
    title: `${headlineOf(s)} — SignalDesk`,
    description: s.summary ?? undefined,
    openGraph: s.image && !s.image.illustrative ? { images: [s.image.url] } : undefined,
  };
}

const fmtUTC = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false }) + " UTC";

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isFinite(n)) notFound();
  const s = await getStory(n);
  if (!s) notFound();
  // Story was consolidated into another one: keep old links working.
  if (s.merged_into) permanentRedirect(`/story/${s.merged_into}`);
  const [stored, tax] = await Promise.all([getBriefing(n), getStoryTaxonomy(n)]);
  const primary = nodeById(s.primary_node) ?? null;
  const [related, moreHere] = await Promise.all([
    getRelatedCoverage(s, tax).catch(() => []),
    primary ? getFeed({ node: primary.id, limit: 6, windowHours: 72, excludeIds: [s.id] }) : Promise.resolve([]),
  ]);
  const chain = primary ? ancestry(primary.id) : [];
  // Secondary placements: the deepest linked node in each other desk.
  const secondary = tax.nodes
    .filter((x) => !x.is_primary && nodeById(x.node_id) && !tax.nodes.some((y) => y.node_id.startsWith(`${x.node_id}/`) && !y.is_primary))
    .filter((x) => x.node_id.split("/")[0] !== primary?.id.split("/")[0] || x.node_id.split("/").length > 1)
    .slice(0, 5);
  const marketIds = instrumentsForStory(s, tax.nodes.map((x) => x.node_id), 12).map((i) => i.id);
  const countries = tax.countries.filter((c) => c.score >= 2 && countryByCode(c.country)).slice(0, 6);

  // Request-time dossier: independent-publisher count and whether there is enough material yet.
  const dossier = buildDossier(s.items as DossierItem[]);
  const entries = sourceEntries(s.items, stored.briefing);
  const thin = dossier.material === "thin" && s.importance < 4;

  const summary = summaryOf(s);
  const [dek] = summary.split(/(?<=[.!?])\s+/);

  return (
    <main className="mx-auto max-w-[1240px] px-4">
      <SetActiveNode id={primary?.id ?? null} />
      <RecordView story={storyRef(s)} />
      <div className="pt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Breadcrumbs items={[...chain.map((c) => ({ label: nodeShort(c), href: `/${c.id}` })), { label: "Story" }]} />
        {primary && (
          <Link href={`/${primary.id}`} className="text-[13px] text-accent-ink hover:underline underline-offset-2">
            More in {nodeShort(primary)} →
          </Link>
        )}
      </div>

      <article className="mt-3">
        {/* Headline block: reading width */}
        <header className="max-w-[760px]">
          <Kicker s={s} />
          <h1 className="mt-3 font-serif text-[32px] sm:text-[44px] font-bold leading-[1.06] tracking-[-0.015em] text-ink">{headlineOf(s)}</h1>
          {dek && <p className="mt-4 font-serif text-[20px] sm:text-[22px] leading-snug text-ink-2">{dek}</p>}
          <div className="mt-4">
            <SaveButton story={storyRef(s)} variant="label" />
          </div>
          <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-muted border-y border-line py-3">
            <div>
              <dt className="kicker">First reported</dt>
              <dd className="font-mono text-ink-2 mt-0.5"><time dateTime={s.first_published_at}>{fmtUTC(s.first_published_at)}</time></dd>
            </div>
            <div>
              <dt className="kicker">Latest report</dt>
              <dd className="mt-0.5 text-ink-2"><Ago iso={s.last_item_at} /></dd>
            </div>
            <div>
              <dt className="kicker">Coverage</dt>
              <dd className="mt-0.5 text-ink-2">
                <span className="font-mono">{s.item_count}</span> reports · <span className="font-mono">{dossier.publisherCount}</span> publishers
                {s.x_count > 0 && <> · <span className="font-mono">{s.x_count}</span> on X</>}
              </dd>
            </div>
            <div className="ml-auto self-end">
              <a href="#sources" className="text-accent-ink font-medium hover:underline underline-offset-2">Jump to original sources ↓</a>
            </div>
          </dl>
        </header>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,760px)_minmax(0,1fr)] gap-10">
          <div className="min-w-0">
            {/* Cover */}
            {s.image && (
              <figure>
                <CoverImage image={s.image} category={s.category} desk={s.primary_node} seed={s.id} ratio="16/9" priority alt={s.image.alt || `Image via ${s.image.credit}`} sizes="(min-width: 1024px) 760px, 100vw" />
                <figcaption className="mt-2 text-[12px] text-muted">
                  {s.image.illustrative ? (
                    <>
                      <span className="kicker text-ink-2 mr-1">Illustrative image</span> Not a photo of this event. Photo by{" "}
                      {s.image.creditUrl ? <a href={s.image.creditUrl} target="_blank" rel="noopener noreferrer" className="underline">{s.image.credit}</a> : s.image.credit} on{" "}
                      {s.image.source === "unsplash" ? (
                        <a href="https://unsplash.com/?utm_source=signaldesk&utm_medium=referral" target="_blank" rel="noopener noreferrer" className="underline">Unsplash</a>
                      ) : (
                        <a href="https://www.pexels.com" target="_blank" rel="noopener noreferrer" className="underline">Pexels</a>
                      )}
                      .
                    </>
                  ) : (
                    <>
                      Image: {s.image.creditUrl ? <a href={s.image.creditUrl} target="_blank" rel="noopener noreferrer" className="underline" data-ev="outbound" data-story={s.id} data-kind="press">{s.image.credit}</a> : s.image.credit}, from the linked report.
                    </>
                  )}
                </figcaption>
              </figure>
            )}

            <SignalDeskBrief
              story={s}
              briefing={stored.briefing}
              version={stored.version}
              at={stored.at}
              attempts={stored.attempts}
              entries={entries}
              publisherCount={dossier.publisherCount}
              thin={thin}
            />

            <section aria-label="Filed under" className="mt-10 border-t border-line pt-5 space-y-3 text-[13px]">
              {primary && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="kicker text-muted w-24 shrink-0">Filed under</span>
                  <Link href={`/${primary.id}`} className="inline-flex items-center h-8 px-3 rounded-full bg-accent-soft text-accent-ink font-semibold hover:underline underline-offset-2">
                    {chain.map(nodeShort).join(" › ")}
                  </Link>
                  {secondary.map((x) => (
                    <Link key={x.node_id} href={`/${x.node_id}`} className="inline-flex items-center h-8 px-3 rounded-full border border-line bg-card text-ink-2 hover:border-ink-2">
                      {ancestry(x.node_id).map(nodeShort).join(" › ")}
                    </Link>
                  ))}
                </div>
              )}
              {countries.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="kicker text-muted w-24 shrink-0">Countries</span>
                  {countries.map((c) => {
                    const k = countryByCode(c.country)!;
                    return (
                      <Link key={c.country} href={countryHref(k)} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-line bg-card text-ink-2 hover:border-ink-2">
                        <span aria-hidden>{flag(k.code)}</span> {k.name}
                      </Link>
                    );
                  })}
                </div>
              )}
              {s.topics.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="kicker text-muted w-24 shrink-0">Topics</span>
                  {s.topics.map((t) => (
                    <Link key={t} href={topicHref(t)} data-ev="filter" data-value={`topic:${t}`} className="inline-flex items-center h-8 px-3 border border-line rounded-full bg-card text-ink-2 hover:border-ink-2">
                      {t}
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <RelatedCoverage items={related} />

            <SourcesList entries={entries} storyId={s.id} hasBrief={!!stored.briefing} />
          </div>

          <aside className="min-w-0">
            <div className="lg:sticky lg:top-20 space-y-8">
              {marketIds.length > 0 && <MarketPanel ids={marketIds} title="Market context" aside />}
              {primary && (
                <section aria-label={`More in ${primary.label}`}>
                  <SectionHead title={`More in ${nodeShort(primary)}`} href={`/${primary.id}`} more="Open" />
                  <div className="mb-5">
                    <FollowButton kind="node" id={primary.id} label={primary.label} size="sm" />
                  </div>
                  <div className="space-y-5">
                    {moreHere.slice(0, 5).map((r) => <CompactItem key={r.id} s={r} from="more-in-node" />)}
                  </div>
                </section>
              )}
            </div>
          </aside>
        </div>
      </article>
    </main>
  );
}
