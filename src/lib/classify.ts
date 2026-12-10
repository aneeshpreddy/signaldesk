// Deterministic story classifier: taxonomy nodes and countries from a story's own text.
// Pure (no I/O) so it is unit-tested and cheap enough to re-run over every story whenever the
// taxonomy changes. Bump TAXONOMY_VERSION when rules change so the pipeline reclassifies.

import { COUNTRIES } from "./countries";
import { ALL_NODES, TAXONOMY, type TaxNode } from "./taxonomy";

export const TAXONOMY_VERSION = 1;

export interface ClassifyInput {
  headline: string;
  summary?: string | null;
  impact?: string | null;
  bullets?: string[];
  topics?: string[];
  category?: string | null;
  desk?: "geo" | "tech";
}

export interface NodeLink {
  id: string;
  score: number;
  primary: boolean;
}

export interface Classification {
  primary: string;
  nodes: NodeLink[];
  countries: { code: string; score: number }[];
}

// ---------------------------------------------------------------------------- matching

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const B = "(?<![\\p{L}\\p{N}])";
const E = "(?![\\p{L}\\p{N}])";

interface Matcher {
  terms: { term: string; re: RegExp }[];
  exclude?: RegExp;
}

function compile(terms: string[] = [], exclude: string[] = []): Matcher {
  return {
    terms: terms.map((t) => {
      const cs = t.startsWith("=");
      const body = cs ? t.slice(1) : t;
      return { term: body.toLowerCase(), re: new RegExp(`${B}${esc(body)}${E}`, cs ? "u" : "iu") };
    }),
    exclude: exclude.length ? new RegExp(`${B}(?:${exclude.map(esc).join("|")})${E}`, "giu") : undefined,
  };
}

/** Distinct terms of `m` found in `text`. */
function found(m: Matcher, text: string): Set<string> {
  const t = m.exclude ? text.replace(m.exclude, " ") : text;
  const out = new Set<string>();
  for (const { term, re } of m.terms) if (re.test(t)) out.add(term);
  return out;
}

const NODE_MATCHERS = new Map<string, Matcher>(ALL_NODES.map((n) => [n.id, compile(n.terms, n.exclude)]));
const COUNTRY_MATCHERS = COUNTRIES.map((c) => ({ c, m: compile(c.terms, c.exclude) }));

interface Texts {
  head: string;
  /** First six words of the headline: what the story leads with. */
  lead: string;
  body: string;
  topicText: string;
  topicsLower: Set<string>;
}

/** Headline hit 3 (+1 if in the lead), body hit 1, hit inside a topic tag 2; per distinct term. */
function termScore(m: Matcher, x: Texts): number {
  const h = found(m, x.head);
  const l = h.size ? found(m, x.lead) : new Set<string>();
  const b = found(m, x.body);
  const t = found(m, x.topicText);
  let s = 0;
  for (const term of new Set([...h, ...b, ...t])) s += (h.has(term) ? 3 : t.has(term) ? 2 : 0) + (l.has(term) ? 1 : 0) + (b.has(term) ? 1 : 0);
  return s;
}

// ---------------------------------------------------------------------------- countries

export function extractCountries(x: Texts): Map<string, number> {
  const out = new Map<string, number>();
  for (const { c, m } of COUNTRY_MATCHERS) {
    let s = Math.min(termScore(m, x), 8);
    if (x.topicsLower.has(c.name.toLowerCase())) s += 4;
    if (s > 0) out.set(c.code, s);
  }
  return out;
}

// ---------------------------------------------------------------------------- nodes

const MAX_OWN = 12;
const DESCEND = 3; // a child joins the primary path at this aggregate score
const LINK = 4; // a node is linked (non-primary) at this own score

function ownScore(n: TaxNode, x: Texts, input: ClassifyInput, countries: Map<string, number>): number {
  if (n.gate && !n.gate.some((c) => countries.has(c))) return -1; // gated out, with its subtree
  let s = termScore(NODE_MATCHERS.get(n.id)!, x);
  for (const t of n.topics ?? []) if (x.topicsLower.has(t.toLowerCase())) s += 4;
  if (input.category && n.categories?.[input.category]) s += n.categories[input.category];
  if (n.countries?.length) {
    const best = Math.max(0, ...n.countries.map((c) => countries.get(c) ?? 0));
    s += best >= 8 ? 5 : best >= 3 ? 3 : best > 0 ? 1 : 0;
  }
  if (n.allCountries?.length && n.allCountries.every((c) => countries.has(c))) {
    const strong = n.allCountries.filter((c) => (countries.get(c) ?? 0) >= 3).length;
    s += strong === n.allCountries.length ? 6 : strong > 0 ? 4 : 2;
  }
  return Math.min(s, MAX_OWN);
}

interface Scored {
  n: TaxNode;
  own: number;
  agg: number;
  kids: Scored[];
}

function score(n: TaxNode, x: Texts, input: ClassifyInput, countries: Map<string, number>): Scored | null {
  const own = ownScore(n, x, input, countries);
  if (own < 0) return null;
  const kids = (n.children ?? []).map((c) => score(c, x, input, countries)).filter((k): k is Scored => !!k);
  const best = Math.max(0, ...kids.map((k) => k.agg));
  return { n, own, agg: own + best, kids };
}

export function textsOf(input: ClassifyInput): Texts {
  const topics = input.topics ?? [];
  return {
    head: input.headline ?? "",
    lead: (input.headline ?? "").split(/\s+/).slice(0, 6).join(" "),
    body: [input.summary, input.impact, ...(input.bullets ?? [])].filter(Boolean).join(" \n "),
    topicText: topics.join(" \n "),
    topicsLower: new Set(topics.map((t) => t.toLowerCase())),
  };
}

export function classify(input: ClassifyInput): Classification {
  const x = textsOf(input);
  const countries = extractCountries(x);
  const desks = TAXONOMY.map((d) => score(d, x, input, countries)).filter((d): d is Scored => !!d);
  desks.sort((a, b) => b.agg - a.agg);

  const links = new Map<string, NodeLink>();
  const add = (id: string, s: number, primary: boolean) => {
    const cur = links.get(id);
    if (!cur) links.set(id, { id, score: s, primary });
    else {
      cur.score = Math.max(cur.score, s);
      cur.primary ||= primary;
    }
  };

  // Primary path: best desk, then the best child while it clears DESCEND.
  let primary: string;
  const top = desks[0];
  if (top && top.agg >= DESCEND) {
    let cur = top;
    add(cur.n.id, cur.agg, true);
    for (;;) {
      const next = [...cur.kids].sort((a, b) => b.agg - a.agg)[0];
      if (!next || next.agg < DESCEND) break;
      cur = next;
      add(cur.n.id, cur.agg, true);
    }
    primary = cur.n.id;
  } else {
    primary = input.desk === "tech" ? "technology" : "geopolitics";
    add(primary, 0, true);
  }

  // Secondary links: any node that clears LINK on its own, plus its ancestors.
  const walk = (s: Scored, chain: Scored[]) => {
    if (s.own >= LINK) for (const a of [...chain, s]) add(a.n.id, a === s ? s.own : a.agg, false);
    for (const k of s.kids) walk(k, [...chain, s]);
  };
  desks.forEach((d) => walk(d, []));

  return {
    primary,
    nodes: [...links.values()].sort((a, b) => Number(b.primary) - Number(a.primary) || b.score - a.score),
    countries: [...countries.entries()].map(([code, s]) => ({ code, score: s })).sort((a, b) => b.score - a.score),
  };
}
