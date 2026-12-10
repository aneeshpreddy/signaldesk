import Link from "next/link";
import { countryByCode, countryHref, flag } from "@/lib/countries";
import { topicHref } from "@/lib/text";

export type WindowKey = "24h" | "3d" | "7d";
export const WINDOWS: Record<WindowKey, { hours: number; label: string; phrase: string }> = {
  "24h": { hours: 24, label: "24 hours", phrase: "in the last 24 hours" },
  "3d": { hours: 72, label: "3 days", phrase: "in the last 3 days" },
  "7d": { hours: 168, label: "7 days", phrase: "in the last 7 days" },
};
export const parseWindow = (w: string | undefined, d: WindowKey = "3d"): WindowKey => (w && w in WINDOWS ? (w as WindowKey) : d);
export type SortKey = "top" | "latest" | "sources";
export const parseSort = (s: string | undefined): SortKey => (s === "latest" || s === "sources" ? s : "top");

export function qs(base: string, cur: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...cur, ...patch })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

export function FilterChip({ on, href, children, value }: { on: boolean; href: string; children: React.ReactNode; value: string }) {
  return (
    <Link
      href={href}
      scroll={false}
      data-ev="filter"
      data-value={value}
      aria-current={on ? "true" : undefined}
      className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3 text-[13px] border rounded-full whitespace-nowrap ${
        on ? "bg-ink text-paper border-ink font-medium" : "border-line bg-card text-ink-2 hover:border-ink-2"
      }`}
    >
      {children}
    </Link>
  );
}

/** Search-within + sort + window + multi-source filters for a scoped listing. GET form: works without JS. */
export function FilterBar({
  base,
  cur,
  placeholder,
}: {
  base: string;
  cur: { q?: string; sort?: string; window?: string; multi?: string };
  placeholder: string;
}) {
  const sort = parseSort(cur.sort);
  const win = parseWindow(cur.window);
  return (
    <div className="sticky top-14 z-20 -mx-4 px-4 bg-paper/95 backdrop-blur border-y border-line py-2">
      <div className="flex flex-col md:flex-row md:items-center gap-2">
        <form action={base} method="get" role="search" className="flex items-center gap-2 md:w-[260px] shrink-0">
          {cur.sort && <input type="hidden" name="sort" value={cur.sort} />}
          {cur.window && <input type="hidden" name="window" value={cur.window} />}
          {cur.multi && <input type="hidden" name="multi" value={cur.multi} />}
          <label className="sr-only" htmlFor="scoped-q">{placeholder}</label>
          <input
            id="scoped-q"
            name="q"
            defaultValue={cur.q ?? ""}
            placeholder={placeholder}
            className="h-9 w-full min-w-0 rounded-full border border-line bg-card px-3.5 text-[14px] placeholder:text-muted focus:border-accent outline-none"
          />
        </form>
        <div className="scroll-x flex items-center gap-2 min-w-0">
          <FilterChip on={sort === "top"} href={qs(base, cur, { sort: undefined })} value="sort:top">Top</FilterChip>
          <FilterChip on={sort === "latest"} href={qs(base, cur, { sort: "latest" })} value="sort:latest">Latest</FilterChip>
          <FilterChip on={sort === "sources"} href={qs(base, cur, { sort: "sources" })} value="sort:sources">Most sources</FilterChip>
          <span aria-hidden className="w-px h-5 bg-line mx-1 shrink-0" />
          {(Object.keys(WINDOWS) as WindowKey[]).map((w) => (
            <FilterChip key={w} on={win === w} href={qs(base, cur, { window: w === "3d" ? undefined : w })} value={`window:${w}`}>
              {WINDOWS[w].label}
            </FilterChip>
          ))}
          <span aria-hidden className="w-px h-5 bg-line mx-1 shrink-0" />
          <FilterChip on={cur.multi === "1"} href={qs(base, cur, { multi: cur.multi === "1" ? undefined : "1" })} value="multi">
            2+ sources
          </FilterChip>
          {(cur.q || cur.sort || cur.window || cur.multi) && (
            <Link href={base} scroll={false} className="shrink-0 pl-1 text-[13px] text-muted underline underline-offset-2 hover:text-ink">
              Clear
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function TopicList({ topics, title = "Trending here" }: { topics: { topic: string; n: number }[]; title?: string }) {
  if (!topics.length) return null;
  return (
    <section aria-label={title}>
      <h2 className="kicker text-[12px] text-ink tracking-[0.1em] border-t-2 border-rule pt-2 mb-3">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {topics.map((t) => (
          <li key={t.topic}>
            <Link href={topicHref(t.topic)} data-ev="filter" data-value={`topic:${t.topic}`} className="inline-flex items-center gap-1.5 h-8 px-3 text-[13px] border border-line bg-card rounded-full text-ink-2 hover:border-ink-2 hover:text-ink">
              {t.topic} <span className="font-mono text-[11px] text-muted">{t.n}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CountryList({ countries, title = "Countries in this coverage" }: { countries: { country: string; n: number }[]; title?: string }) {
  const known = countries.filter((c) => countryByCode(c.country));
  if (!known.length) return null;
  return (
    <section aria-label={title}>
      <h2 className="kicker text-[12px] text-ink tracking-[0.1em] border-t-2 border-rule pt-2 mb-3">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {known.map((c) => {
          const k = countryByCode(c.country)!;
          return (
            <li key={c.country}>
              <Link href={countryHref(k)} className="inline-flex items-center gap-1.5 h-8 px-3 text-[13px] border border-line bg-card rounded-full text-ink-2 hover:border-ink-2 hover:text-ink">
                <span aria-hidden>{flag(k.code)}</span> {k.name} <span className="font-mono text-[11px] text-muted">{c.n}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
