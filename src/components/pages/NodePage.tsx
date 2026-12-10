import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState, SectionHead } from "@/components/blocks";
import { CompactItem, FeatureCard, HeroStory, LatestItem, StandardCard } from "@/components/cards";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import FollowButton from "@/components/nav/FollowButton";
import { getFeed, getNodeCounts, getScopedCountries, getScopedTopics, type Story } from "@/lib/queries";
import { ancestry, nodeById, nodeShort, type TaxNode } from "@/lib/taxonomy";
import MarketPanel, { instrumentsForNode } from "@/components/market/MarketPanel";
import { CountryList, FilterBar, parseSort, parseWindow, TopicList, WINDOWS } from "./shared";

// Landing page for any taxonomy node: a desk (/markets), a subcategory (/markets/precious-metals)
// or a third level (/geopolitics/middle-east/iran). Everything is a live query over story links.

export type NodeSP = { q?: string; sort?: string; window?: string; multi?: string };
type Props = { params: Promise<{ path?: string[] }>; searchParams: Promise<NodeSP> };

function resolve(desk: string, path: string[] | undefined): TaxNode | undefined {
  return nodeById([desk, ...(path ?? [])].join("/"));
}

export function nodeMetadata(desk: string) {
  return async ({ params }: Props): Promise<Metadata> => {
    const n = resolve(desk, (await params).path);
    if (!n) return {};
    const chain = ancestry(n.id);
    return {
      title: `${chain.length > 1 ? `${n.label} — ${nodeShort(chain[0])}` : n.label} — SignalDesk`,
      description: n.description,
    };
  };
}

export function nodePage(desk: string) {
  return async function Page({ params, searchParams }: Props) {
    const node = resolve(desk, (await params).path);
    if (!node) notFound();
    return <NodePage node={node} sp={await searchParams} />;
  };
}

async function NodePage({ node, sp }: { node: TaxNode; sp: NodeSP }) {
  const chain = ancestry(node.id);
  const parent = chain.length > 1 ? chain[chain.length - 2] : null;
  const win = parseWindow(sp.window);
  const hours = WINDOWS[win].hours;
  const sort = parseSort(sp.sort);
  const q = sp.q?.trim() || undefined;
  const filtering = !!(q || sp.sort || sp.multi);
  const base = `/${node.id}`;

  const [stories, counts, topics, countries] = await Promise.all([
    getFeed({ node: node.id, q, sort, multi: sp.multi === "1", windowHours: hours, limit: 40 }),
    getNodeCounts(hours),
    getScopedTopics({ node: node.id }, hours, 12),
    getScopedCountries(node.id, hours, 10),
  ]);

  // Subcategory navigation: children; for a leaf, its siblings (so readers can move sideways).
  const navNodes = node.children?.length ? node.children : parent?.children ?? [];
  const showingSiblings = !node.children?.length && !!parent;

  // Unfiltered landing: featured + top list + per-subcategory blocks.
  let childBlocks: { n: TaxNode; stories: Story[] }[] = [];
  let latest: Story[] = [];
  const used = new Set<number>();
  if (!filtering && stories.length) {
    const kids = (node.children ?? []).filter((c) => (counts[c.id] ?? 0) > 0).sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0)).slice(0, 6);
    const [lat, ...kidFeeds] = await Promise.all([
      getFeed({ node: node.id, sort: "latest", limit: 8, windowHours: hours }),
      ...kids.map((k) => getFeed({ node: k.id, limit: 6, windowHours: hours })),
    ]);
    latest = lat;
    const lead = stories.slice(0, 3).find((s) => s.image) ?? stories[0];
    used.add(lead.id);
    stories.slice(0, 7).forEach((s) => used.add(s.id));
    childBlocks = kids
      .map((k, i) => {
        const pick = kidFeeds[i].filter((s) => !used.has(s.id)).slice(0, 3);
        pick.forEach((s) => used.add(s.id));
        return { n: k, stories: pick };
      })
      .filter((b) => b.stories.length);
  }

  const lead = filtering ? null : stories.slice(0, 3).find((s) => s.image) ?? stories[0];
  const rest = lead ? stories.filter((s) => s.id !== lead.id).slice(0, 6) : stories;
  const newest = stories.reduce<string | null>((m, s) => (!m || s.last_item_at > m ? s.last_item_at : m), null);

  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-5">
      <Breadcrumbs items={chain.map((n, i) => ({ label: nodeShort(n), href: i < chain.length - 1 ? `/${n.id}` : undefined }))} />

      <header className="pt-4 pb-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="min-w-0">
          <p className="kicker text-accent-ink">{parent ? nodeShort(chain[0]) : "News desk"}</p>
          <h1 className="mt-1 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04] text-ink">{node.label}</h1>
          <p className="mt-2 text-[16px] md:text-[17px] text-ink-2 max-w-2xl">{node.description}</p>
          <p className="mt-2 text-[13px] text-muted" aria-live="polite">
            <span className="font-mono">{counts[node.id] ?? 0}</span> stor{(counts[node.id] ?? 0) === 1 ? "y" : "ies"} {WINDOWS[win].phrase}
            {newest && <> · updated {new Date(newest).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</>}
          </p>
        </div>
        <FollowButton kind="node" id={node.id} label={node.label} />
      </header>

      {navNodes.length > 0 && (
        <nav aria-label={`${nodeShort(node)} subcategories`} className="mb-4">
          <ul className="scroll-x flex items-center gap-2 pb-1">
            {showingSiblings && parent && (
              <li className="shrink-0">
                <Link href={`/${parent.id}`} className="inline-flex items-center h-9 px-3 text-[13px] rounded-full border border-line text-ink-2 hover:border-ink-2">
                  ← All {nodeShort(parent)}
                </Link>
              </li>
            )}
            {navNodes.map((c) => {
              const on = c.id === node.id;
              const n = counts[c.id] ?? 0;
              return (
                <li key={c.id} className="shrink-0">
                  <Link
                    href={`/${c.id}`}
                    aria-current={on ? "page" : undefined}
                    className={`inline-flex items-center gap-1.5 h-9 px-3 text-[13px] rounded-full border whitespace-nowrap ${
                      on ? "bg-ink text-paper border-ink font-semibold" : n ? "border-line bg-card text-ink hover:border-ink-2" : "border-line text-muted hover:border-ink-2"
                    }`}
                  >
                    {nodeShort(c)}
                    <span className={`font-mono text-[11px] ${on ? "opacity-85" : "text-muted"}`}>{n}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {!filtering && <MarketPanel ids={instrumentsForNode(node.id)} />}

      <FilterBar base={base} cur={sp} placeholder={`Search ${nodeShort(node)}…`} />

      {!stories.length ? (
        <div className="mt-8">
          <EmptyState title={q ? `No ${nodeShort(node)} stories match “${q}”.` : `No ${node.label} stories ${WINDOWS[win].phrase}.`}>
            <p>
              SignalDesk only lists stories its sources have actually reported.{" "}
              {win !== "7d" && (
                <>
                  Try{" "}
                  <Link href={`${base}?window=7d`} className="text-accent-ink underline">the last 7 days</Link>
                  {parent ? " or " : "."}
                </>
              )}
              {parent && (
                <>
                  see all of <Link href={`/${parent.id}`} className="text-accent-ink underline">{parent.label}</Link>.
                </>
              )}
            </p>
          </EmptyState>
        </div>
      ) : filtering || !lead ? (
        <div className="mt-6 grid md:grid-cols-2 md:gap-x-8">
          {stories.map((s) => (
            <div key={s.id} className="py-5 border-b border-line">
              <StandardCard s={s} from="node-results" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <section aria-label="Featured" className="pt-6">
            <HeroStory s={lead} />
          </section>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-10">
            <section aria-label={`Top in ${nodeShort(node)}`} className="min-w-0">
              <SectionHead title={`Top in ${nodeShort(node)}`} href={`${base}?sort=top`} more="All stories" />
              {rest.slice(0, 2).length > 0 && (
                <div className="grid gap-8 md:grid-cols-2 pb-6 border-b border-line">
                  {rest.slice(0, 2).map((s) => <FeatureCard key={s.id} s={s} from="node-feature" />)}
                </div>
              )}
              <div className="grid md:grid-cols-2 md:gap-x-8">
                {rest.slice(2).map((s) => (
                  <div key={s.id} className="py-5 border-b border-line">
                    <StandardCard s={s} from="node-grid" />
                  </div>
                ))}
              </div>
            </section>
            <aside className="min-w-0 space-y-10">
              <section aria-label="Latest">
                <SectionHead title="Latest" href={`${base}?sort=latest`} more="All" />
                <ol className="border-l border-line ml-[3px]">
                  {latest.map((s) => <LatestItem key={s.id} s={s} />)}
                </ol>
              </section>
              <TopicList topics={topics} />
              <CountryList countries={countries} />
            </aside>
          </div>

          {childBlocks.length > 0 && (
            <div className="mt-12 grid gap-10 md:grid-cols-2">
              {childBlocks.map((b) => (
                <section key={b.n.id} aria-label={b.n.label} className="min-w-0">
                  <SectionHead title={b.n.label} href={`/${b.n.id}`} more={`${counts[b.n.id] ?? 0} stories`} />
                  <div className="space-y-5">
                    {b.stories.map((s) => <CompactItem key={s.id} s={s} from="node-child" />)}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
