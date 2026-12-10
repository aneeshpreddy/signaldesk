import Link from "next/link";
import { Change, StatusBadge } from "@/components/market/Quote";
import PriceChart from "@/components/market/PriceChart";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import { SetActiveNode } from "@/components/nav/activeNode";
import { Ago, headlineOf } from "@/components/ui/Meta";
import { fmtValue, sourceShort } from "@/lib/market/format";
import { GROUPS, PROVIDERS } from "@/lib/market/instruments";
import { relatedByInstrument } from "@/lib/market/related";
import { getMarketSeries, getMarketSnapshot, type Quote } from "@/lib/market/service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Market snapshot — SignalDesk" };

const STATUS_HELP: [string, string][] = [
  ["Live", "Streaming from a licensed real-time feed. No instrument currently qualifies, so nothing is labelled live."],
  ["Delayed", "A recent price that is not streaming: a trade cached by SignalDesk for a few minutes, or a spot price the provider updates several times a day. Its age is shown."],
  ["End of day", "The latest daily close or reference fixing, dated."],
  ["Closed", "The market is shut (weekend or outside the session): the last price is shown with its date."],
  ["Stale", "The source has not updated for longer than expected. The last value is shown with its date and should not be read as current."],
];

function Stat({ label, q, v }: { label: string; q: Quote; v: number | null }) {
  if (v == null) return null;
  return (
    <div>
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="font-mono text-[13px] tabular-nums text-ink">{fmtValue(q, v)}</dd>
    </div>
  );
}

export default async function MarketSnapshot() {
  const snap = await getMarketSnapshot();
  // Only instruments with a real value are listed; anything without a licensed source is left out.
  const shown = snap.quotes.filter((q) => q.value != null);
  const live = shown.map((q) => q.id);
  const groups = GROUPS.filter((g) => shown.some((q) => q.group === g.id));
  const activeProviders = Object.values(PROVIDERS).filter((p) => shown.some((q) => q.provider?.id === p.id));
  const [series, related] = await Promise.all([
    getMarketSeries(live, 366).catch(() => ({}) as Record<string, { d: string; value: number }[]>),
    relatedByInstrument(live, 2).catch(() => ({}) as Awaited<ReturnType<typeof relatedByInstrument>>),
  ]);

  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-5 pb-10">
      <SetActiveNode id="markets" />
      <Breadcrumbs items={[{ label: "Markets", href: "/markets" }, { label: "Market snapshot" }]} />
      <header className="pt-4 pb-5 border-b border-line">
        <p className="kicker text-accent-ink">Markets</p>
        <h1 className="mt-1 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04]">Market snapshot</h1>
        <p className="mt-2 text-[16px] text-ink-2 max-w-3xl">
          Currencies, energy, metals, bond yields and crypto, each with its source, timestamp and status. Values come only from providers
          we are permitted to republish; markets without such a source are left out rather than estimated.
        </p>
        <p className="mt-2 text-[12px] text-muted">
          {snap.fetchedAt ? (
            <>
              Data last refreshed <Ago iso={snap.fetchedAt} /> · daily series refresh every 2 hours, crypto every 5 minutes.
            </>
          ) : (
            "Market data has not been fetched yet."
          )}{" "}
          <Link href="#sources" className="underline underline-offset-2 hover:text-ink">Sources and licensing</Link>
        </p>
        <nav aria-label="Jump to group" className="mt-4 scroll-x flex gap-2">
          {groups.map((g) => (
            <a key={g.id} href={`#${g.id}`} className="shrink-0 inline-flex items-center h-8 px-3 text-[13px] rounded-full border border-line bg-card hover:border-ink-2">
              {g.label}
            </a>
          ))}
        </nav>
      </header>

      <details className="mt-4 rounded-[4px] border border-line bg-card px-4 py-3 text-[13px]">
        <summary className="cursor-pointer font-semibold text-ink">What the status labels mean</summary>
        <dl className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-[max-content_1fr]">
          {STATUS_HELP.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-semibold text-ink-2">{k}</dt>
              <dd className="text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </details>

      {groups.map((g) => {
        const priced = shown.filter((q) => q.group === g.id);
        return (
          <section key={g.id} id={g.id} aria-labelledby={`${g.id}-h`} className="pt-8 scroll-mt-20">
            <div className="flex items-baseline justify-between border-t-2 border-rule pt-2 mb-4">
              <h2 id={`${g.id}-h`} className="kicker text-[12px] text-ink tracking-[0.1em]">{g.label}</h2>
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
                {priced.map((q) => (
                  <article key={q.id} id={q.id} className="scroll-mt-24 rounded-[4px] border border-line bg-card p-4 min-w-0">
                    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="min-w-0">
                        <h3 className="text-[16px] font-semibold text-ink">{q.name}</h3>
                        <p className="text-[12px] text-muted">{q.benchmark}</p>
                      </div>
                      <StatusBadge status={q.status} />
                    </header>
                    <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-mono text-[28px] leading-none text-ink">
                        {fmtValue(q)}
                        {q.unitShort === "%" ? "%" : ""}
                      </span>
                      <span className="text-[12px] text-muted">{q.unit}</span>
                      <Change q={q} className="text-[14px]" />
                      {q.changeBasis && <span className="text-[12px] text-muted">{q.changeBasis}</span>}
                    </p>
                    <p className="mt-1 text-[12px] text-muted">
                      {q.statusNote} · Source:{" "}
                      <a href={q.provider!.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">
                        {sourceShort(q)}
                        {q.provider!.id === "fred" ? " via FRED" : ""}
                      </a>
                      {q.exchange && <> · {q.exchange}</>}
                      {q.asOf && <> · Source time <time dateTime={q.asOf}>{q.cadence === "daily" ? q.asOf.slice(0, 10) : new Date(q.asOf).toUTCString().slice(5, 22) + " UTC"}</time></>}
                      {q.retrievedAt && <> · Retrieved <time dateTime={q.retrievedAt}>{new Date(q.retrievedAt).toUTCString().slice(5, 22)} UTC</time></>}
                    </p>
                    {q.error && <p className="mt-1 text-[12px] text-warn">{q.error}</p>}
                    <div className="mt-3 border-y border-line py-2">
                      <dl className="grid grid-cols-4 gap-2">
                        <Stat label="Prev. close" q={q} v={q.prevClose} />
                        <Stat label={q.cadence === "realtime" ? "24 h open" : "Open"} q={q} v={q.open} />
                        <Stat label={q.cadence === "realtime" ? "24 h high" : "High"} q={q} v={q.high} />
                        <Stat label={q.cadence === "realtime" ? "24 h low" : "Low"} q={q} v={q.low} />
                      </dl>
                      {q.cadence === "daily" && (
                        <p className="mt-1 text-[11px] text-muted">The source publishes one value per day, so there is no open, high or low.</p>
                      )}
                      {q.provider?.id === "goldapi" && (
                        <p className="mt-1 text-[11px] text-muted">The provider publishes a spot price only (no open, high, low or previous close). The change compares with the last price SignalDesk recorded on the previous day.</p>
                      )}
                    </div>
                    <div className="mt-3">
                      <PriceChart name={q.name} points={series[q.id] ?? []} digits={q.digits} unit={q.unitShort || q.unit} />
                    </div>
                    <Related items={related[q.id]} />
                  </article>
                ))}
            </div>
          </section>
        );
      })}

      <section id="sources" aria-labelledby="sources-h" className="pt-10 scroll-mt-20">
        <div className="border-t-2 border-rule pt-2 mb-4">
          <h2 id="sources-h" className="kicker text-[12px] text-ink tracking-[0.1em]">Sources and licensing</h2>
        </div>
        <ul className="grid gap-4 md:grid-cols-3 text-[13px]">
          {activeProviders.map((p) => (
            <li key={p.id} className="rounded-[4px] border border-line bg-card p-4">
              <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline underline-offset-2">{p.name}</a>
              <p className="mt-1.5 text-ink-2">{p.licence}</p>
              <p className="mt-1.5 text-muted">{p.cadence}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[13px] text-muted max-w-3xl">
          Exchange indices (Sensex, Nifty 50, S&amp;P 500 and others) and the Indian IBJA gold and silver rates are not shown: they need
          a commercial data licence or the owner’s written permission, even for delayed or end-of-day values, and we do not scrape
          exchange or association websites. International gold and silver spot prices (US$ per troy ounce) are a different benchmark from
          Indian rates and are never converted into one. Prices are for information only and are not investment advice.
        </p>
      </section>
    </main>
  );
}

function Related({ items }: { items?: { story: import("@/lib/queries").Story; terms: string[] }[] }) {
  if (!items?.length) return null;
  return (
    <div className="mt-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">In the news</p>
      <ul className="mt-1 space-y-1.5">
        {items.map(({ story, terms }) => (
          <li key={story.id} className="text-[13px] leading-snug">
            <Link href={`/story/${story.id}`} data-ev="open_story" data-story={story.id} data-from="market" className="text-ink hover:underline underline-offset-2">
              {headlineOf(story)}
            </Link>
            <span className="block text-[11px] text-muted">
              Mentions {terms.join(", ")} · <Ago iso={story.last_item_at} />
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[11px] text-muted italic">Shown because the coverage concerns this market, not because it explains the move.</p>
    </div>
  );
}
