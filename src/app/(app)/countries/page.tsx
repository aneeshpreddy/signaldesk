import Link from "next/link";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import { COUNTRIES, countryByCode, countryHref, FEATURED_COUNTRIES, flag, type Country } from "@/lib/countries";
import { getCountryCounts } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Country Explorer — SignalDesk", description: "News by country: every story that names a country in its headline, summary or tags." };

const REGIONS: Country["region"][] = ["Americas", "Europe", "Middle East", "South Asia", "East Asia & Pacific", "Africa", "Central Asia"];

export default async function Countries() {
  const counts = await getCountryCounts(72);
  const featured = FEATURED_COUNTRIES.map((c) => countryByCode(c)!);
  return (
    <main className="mx-auto max-w-[1240px] px-4 pt-5">
      <Breadcrumbs items={[{ label: "Country Explorer" }]} />
      <header className="pt-4 pb-6">
        <p className="kicker text-accent-ink">Explore</p>
        <h1 className="mt-1 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04] text-ink">Country Explorer</h1>
        <p className="mt-2 text-[16px] text-ink-2 max-w-2xl">
          The news by country. A story is listed under a country only when its headline, summary or tags name it; counts are
          stories from the last 3 days.
        </p>
      </header>

      <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        {featured.map((c) => (
          <li key={c.code}>
            <Link href={countryHref(c)} className="group flex items-center gap-3 rounded-[4px] border border-line bg-card px-4 py-3.5 hover:border-ink-2">
              <span aria-hidden className="text-[30px] leading-none">{flag(c.code)}</span>
              <span className="min-w-0">
                <span className="block font-serif text-[18px] font-semibold text-ink group-hover:underline underline-offset-2 truncate">{c.name}</span>
                <span className="block text-[12px] text-muted"><span className="font-mono">{counts[c.code] ?? 0}</span> stories</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-12 grid gap-10 md:grid-cols-2 lg:grid-cols-3">
        {REGIONS.map((r) => {
          const list = COUNTRIES.filter((c) => c.region === r).sort((a, b) => (counts[b.code] ?? 0) - (counts[a.code] ?? 0) || a.name.localeCompare(b.name));
          return (
            <section key={r} aria-label={r}>
              <h2 className="kicker text-[12px] text-ink tracking-[0.1em] border-t-2 border-rule pt-2 mb-2">{r}</h2>
              <ul className="divide-y divide-line">
                {list.map((c) => (
                  <li key={c.code}>
                    <Link href={countryHref(c)} className={`flex items-center gap-2.5 py-2 hover:underline underline-offset-2 ${counts[c.code] ? "text-ink" : "text-muted"}`}>
                      <span aria-hidden>{flag(c.code)}</span>
                      <span className="flex-1">{c.name}</span>
                      <span className="font-mono text-[12px] text-muted">{counts[c.code] ?? 0}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </main>
  );
}
