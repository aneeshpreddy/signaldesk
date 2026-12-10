import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState, SectionHead } from "@/components/blocks";
import { CompactItem, HeroStory, LatestItem, StandardCard } from "@/components/cards";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import FollowButton from "@/components/nav/FollowButton";
import { TopicList } from "@/components/pages/shared";
import { countryByCode, countryBySlug, countryHref, flag } from "@/lib/countries";
import { getCoCountries, getFeed, getScopedTopics, type Story } from "@/lib/queries";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ with?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = countryBySlug((await params).slug);
  return c ? { title: `${c.name} — Country Explorer — SignalDesk`, description: `Latest news naming ${c.name}: geopolitics, economy, markets and international relations.` } : {};
}

const H = 72;

export default async function CountryPage({ params, searchParams }: Props) {
  const c = countryBySlug((await params).slug);
  if (!c) notFound();
  const withC = countryBySlug((await searchParams).with ?? "") ?? null;

  if (withC) return <Pair a={c} b={withC} />;

  const [top, latest, geo, econ, mkts, biz, co, topics] = await Promise.all([
    getFeed({ country: c.code, countryMin: 3, limit: 8, windowHours: H }),
    getFeed({ country: c.code, sort: "latest", limit: 8, windowHours: H }),
    getFeed({ country: c.code, node: "geopolitics", limit: 6, windowHours: H }),
    getFeed({ country: c.code, node: "economy", limit: 4, windowHours: H }),
    getFeed({ country: c.code, node: "markets", limit: 4, windowHours: H }),
    getFeed({ country: c.code, node: "business", limit: 4, windowHours: H }),
    getCoCountries(c.code, H, 8),
    getScopedTopics({ country: c.code }, H, 12),
  ]);

  const used = new Set<number>();
  const take = (xs: Story[], n: number) => {
    const out = xs.filter((s) => !used.has(s.id)).slice(0, n);
    out.forEach((s) => used.add(s.id));
    return out;
  };
  const lead = top.slice(0, 3).find((s) => s.image) ?? top[0] ?? latest[0];
  if (lead) used.add(lead.id);
  const geoS = take(geo, 4);
  const econS = take([...econ, ...mkts].sort((a, b) => b.importance - a.importance), 4);
  const bizS = take(biz, 3);
  const total = new Set([...top, ...latest, ...geo, ...econ, ...mkts, ...biz].map((s) => s.id)).size;

  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-5">
      <Breadcrumbs items={[{ label: "Countries", href: "/countries" }, { label: c.name }]} />
      <header className="pt-4 pb-6 grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="flex items-center gap-4 min-w-0">
          <span role="img" aria-label={`Flag of ${c.name}`} className="text-[52px] leading-none">{flag(c.code)}</span>
          <div className="min-w-0">
            <p className="kicker text-accent-ink">{c.region}</p>
            <h1 className="mt-1 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04] text-ink">{c.name}</h1>
            <p className="mt-1 text-[13px] text-muted">Stories naming {c.name} in the last 3 days{total ? "" : ": none yet"}.</p>
          </div>
        </div>
        <FollowButton kind="country" id={c.slug} label={c.name} />
      </header>

      {!lead ? (
        <EmptyState title={`No stories name ${c.name} in the last 3 days.`}>
          <p>
            Browse the <Link href="/countries" className="text-accent-ink underline">Country Explorer</Link> for countries in the news now.
          </p>
        </EmptyState>
      ) : (
        <>
          <section aria-label="Lead development">
            <HeroStory s={lead} />
          </section>
          <div className="mt-10 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-10">
            <div className="min-w-0 space-y-10">
              {geoS.length > 0 && <Block title="Geopolitics & security" stories={geoS} />}
              {econS.length > 0 && <Block title="Economy & markets" stories={econS} />}
              {bizS.length > 0 && <Block title="Business & industry" stories={bizS} />}
            </div>
            <aside className="min-w-0 space-y-10">
              <section aria-label="Latest">
                <SectionHead title="Latest developments" />
                <ol className="border-l border-line ml-[3px]">
                  {latest.map((s) => <LatestItem key={s.id} s={s} />)}
                </ol>
              </section>
              {co.length > 0 && (
                <section aria-label="International relations">
                  <h2 className="kicker text-[12px] text-ink tracking-[0.1em] border-t-2 border-rule pt-2 mb-1">International relations</h2>
                  <p className="text-[12px] text-muted mb-2">Countries named in the same stories.</p>
                  <ul className="divide-y divide-line">
                    {co.filter((x) => countryByCode(x.country)).map((x) => {
                      const k = countryByCode(x.country)!;
                      return (
                        <li key={x.country}>
                          <Link href={`${countryHref(c)}?with=${k.slug}`} className="flex items-center gap-2.5 py-2 text-ink hover:underline underline-offset-2">
                            <span aria-hidden>{flag(k.code)}</span>
                            <span className="flex-1">{c.name} &amp; {k.name}</span>
                            <span className="font-mono text-[12px] text-muted">{x.n}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
              <TopicList topics={topics} title="Related topics" />
            </aside>
          </div>
        </>
      )}
    </main>
  );
}

function Block({ title, stories, href }: { title: string; stories: Story[]; href?: string }) {
  return (
    <section aria-label={title}>
      <SectionHead title={title} href={href} />
      <div className="grid md:grid-cols-2 md:gap-x-8">
        {stories.map((s) => (
          <div key={s.id} className="py-4 border-b border-line">
            <StandardCard s={s} from="country" />
          </div>
        ))}
      </div>
    </section>
  );
}

async function Pair({ a, b }: { a: NonNullable<ReturnType<typeof countryBySlug>>; b: NonNullable<ReturnType<typeof countryBySlug>> }) {
  const both = (await getFeed({ country: a.code, countryMin: 2, limit: 60, windowHours: H })).filter(Boolean);
  const ids = both.map((s) => s.id);
  const withB = ids.length ? await getFeed({ ids, country: b.code, countryMin: 2, limit: 40, windowHours: H }) : [];
  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-5">
      <Breadcrumbs items={[{ label: "Countries", href: "/countries" }, { label: a.name, href: countryHref(a) }, { label: `with ${b.name}` }]} />
      <header className="pt-4 pb-6">
        <p className="kicker text-accent-ink">International relations</p>
        <h1 className="mt-1 font-serif text-[32px] sm:text-[40px] font-bold tracking-[-0.015em] leading-[1.06] text-ink">
          <span aria-hidden>{flag(a.code)}</span> {a.name} &amp; <span aria-hidden>{flag(b.code)}</span> {b.name}
        </h1>
        <p className="mt-2 text-[13px] text-muted">
          <span className="font-mono">{withB.length}</span> stories in the last 3 days name both. See <Link href={countryHref(b)} className="text-accent-ink underline">{b.name}</Link>.
        </p>
      </header>
      {withB.length ? (
        <div className="grid md:grid-cols-2 md:gap-x-8">
          {withB.map((s) => (
            <div key={s.id} className="py-4 border-b border-line">
              <CompactItem s={s} from="country-pair" />
            </div>
          ))}
        </div>
      ) : (
        <EmptyState title={`No recent stories name both ${a.name} and ${b.name}.`} />
      )}
    </main>
  );
}
