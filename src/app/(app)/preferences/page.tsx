import Breadcrumbs from "@/components/nav/Breadcrumbs";
import PreferencesForm from "@/components/personal/PreferencesForm";
import { countryByCode, FEATURED_COUNTRIES } from "@/lib/countries";
import { SUGGESTED_FOLLOWS, TAXONOMY } from "@/lib/taxonomy";

export const metadata = { title: "Reading preferences — SignalDesk" };

export default function PreferencesPage() {
  const desks = TAXONOMY.map((d) => ({ kind: "node" as const, key: d.id, label: d.label }));
  const sections = SUGGESTED_FOLLOWS.filter((f) => f.kind !== "country" && !desks.some((d) => d.key === f.key));
  const countries = FEATURED_COUNTRIES.flatMap((code) => {
    const c = countryByCode(code);
    return c ? [{ kind: "country" as const, key: c.slug, label: c.name }] : [];
  });
  return (
    <main className="mx-auto max-w-[820px] px-4 pt-5 pb-10">
      <Breadcrumbs items={[{ label: "Preferences" }]} />
      <header className="pt-4">
        <h1 className="font-serif text-[34px] sm:text-[40px] font-bold tracking-[-0.015em] leading-[1.05]">Reading preferences</h1>
        <p className="mt-2 text-[15px] text-ink-2">
          Choose what you want to see more of and how stories open. Changes save as you make them, in this browser only. No account needed.
        </p>
      </header>
      <PreferencesForm desks={desks} sections={sections} countries={countries} />
    </main>
  );
}
