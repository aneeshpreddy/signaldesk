// In-memory matching of a query against the taxonomy and the country gazetteer (no DB).
import { COUNTRIES, flag, type Country } from "./countries";
import { ALL_NODES, ancestry, nodeShort, type TaxNode } from "./taxonomy";

export interface SectionHit {
  id: string;
  label: string;
  path: string; // "Markets › Gold & silver"
}
export interface CountryHit {
  slug: string;
  name: string;
  flag: string;
  code: string;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

function nodeScore(n: TaxNode, q: string): number {
  const label = norm(n.label);
  const short = norm(n.short ?? "");
  if (label === q || short === q || n.slug === q.replace(/ /g, "-")) return 10;
  if (label.startsWith(q) || short.startsWith(q)) return 7;
  if (q.length >= 3 && (label.includes(q) || short.includes(q))) return 5;
  if ((n.topics ?? []).some((t) => norm(t) === q)) return 4;
  if ((n.terms ?? []).some((t) => norm(t.replace(/^=/, "")) === q)) return 3;
  return 0;
}

export function matchSections(raw: string, limit = 4): SectionHit[] {
  const q = norm(raw);
  if (q.length < 2) return [];
  return ALL_NODES.map((n) => ({ n, s: nodeScore(n, q) - n.id.split("/").length * 0.1 }))
    .filter((x) => x.s > 1)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ n }) => ({ id: n.id, label: n.label, path: ancestry(n.id).map(nodeShort).join(" › ") }));
}

function countryScore(c: Country, q: string): number {
  const name = norm(c.name);
  if (name === q || c.code.toLowerCase() === q) return 10;
  if (name.startsWith(q)) return 7;
  if (c.terms.some((t) => norm(t.replace(/^=/, "")) === q)) return 6;
  if (q.length >= 3 && c.terms.some((t) => norm(t.replace(/^=/, "")).startsWith(q))) return 4;
  return 0;
}

export function matchCountries(raw: string, limit = 3): CountryHit[] {
  const q = norm(raw);
  if (q.length < 2) return [];
  return COUNTRIES.map((c) => ({ c, s: countryScore(c, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ c }) => ({ slug: c.slug, name: c.name, flag: flag(c.code), code: c.code }));
}
