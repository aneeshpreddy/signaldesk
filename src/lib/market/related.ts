// Coverage related to a market instrument: stories filed under the instrument's taxonomy node that
// also mention one of its terms. This is topical association only; the UI says so and never claims
// a story caused a price move.
import { getFeed, type Story } from "../queries";
import { INSTRUMENTS, type Instrument } from "./instruments";

const textOf = (s: Story) => ` ${[s.headline, s.fallback_title, s.summary, s.impact, ...(s.topics ?? [])].filter(Boolean).join(" ").toLowerCase()} `;

const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whole-word (or whole-phrase) match, so "oil" does not match "toil" and "fed" not "fedex". */
const has = (t: string, v: string) => new RegExp(`(^|[^a-z0-9])${esc(v)}([^a-z0-9]|$)`).test(t);
/** Distinct matched terms; a term inside a longer matched phrase ("oil" in "oil prices") counts once. */
const hits = (inst: Instrument, t: string) => {
  const h = [...new Set(inst.via)].filter((v) => has(t, v));
  return h.filter((v) => !h.some((w) => w !== v && w.includes(v)));
};

function matches(inst: Instrument, s: Story) {
  return hits(inst, textOf(s)).length;
}

/** Macro terms shared by many instruments: context, but never enough on their own to link a story. */
const GENERIC = new Set([
  "dollar", "federal reserve", "fed", "interest rate", "inflation", "earnings", "gdp", "central bank", "central banks",
  "rate cut", "rate hike", "recession", "jobs report", "stock market", "wall street", "hawkish", "dovish",
]);
const specificHits = (inst: Instrument, s: Story) => hits(inst, textOf(s)).filter((t) => !GENERIC.has(t)).length;

/**
 * Up to `limit` related stories per instrument id, from the last 72 hours. Stories filed under the
 * instrument's own taxonomy node qualify with one matching term and rank first; stories from any other
 * desk (e.g. a Strait of Hormuz shipping story under Geopolitics, for Brent) need two distinct terms,
 * at least one specific to the instrument (not just "dollar" + "Federal Reserve"), so a passing
 * mention is not enough. This is topical association only, never a causal claim.
 */
export async function relatedByInstrument(ids: string[], limit = 3): Promise<Record<string, { story: Story; terms: string[] }[]>> {
  const list = INSTRUMENTS.filter((i) => ids.includes(i.id));
  const nodes = [...new Set(list.map((i) => i.node))];
  const [feeds, wide] = await Promise.all([
    Promise.all(nodes.map(async (n) => [n, await getFeed({ node: n, windowHours: 72, limit: 24 }).catch(() => [] as Story[])] as const)).then((e) => new Map(e)),
    getFeed({ windowHours: 72, limit: 120 }).catch(() => [] as Story[]),
  ]);
  const out: Record<string, { story: Story; terms: string[] }[]> = {};
  for (const inst of list) {
    const own = feeds.get(inst.node) ?? [];
    const ownIds = new Set(own.map((s) => s.id));
    const cand = [
      // Own-section stories rank first; other desks need two terms, at least one specific to the instrument.
      ...own.map((s) => ({ s, n: matches(inst, s), bonus: 2 })).filter((x) => x.n >= 1),
      ...wide
        .filter((s) => !ownIds.has(s.id))
        .map((s) => ({ s, n: matches(inst, s), bonus: 0 }))
        .filter((x) => x.n >= 2 && specificHits(inst, x.s) >= 1),
    ];
    out[inst.id] = cand
      .sort((a, b) => b.n + b.bonus - (a.n + a.bonus) || b.s.importance - a.s.importance)
      .slice(0, limit)
      .map(({ s }) => ({ story: s, terms: hits(inst, textOf(s)).slice(0, 3) }));
  }
  return out;
}

/** Instruments a story is about, for the "Market context" box on story pages. */
export function instrumentsForStory(s: Story, nodeIds: string[], max = 4): Instrument[] {
  const t = textOf(s);
  return INSTRUMENTS.map((i) => ({
    i,
    n: hits(i, t).length + (nodeIds.some((n) => n === i.node || n.startsWith(`${i.node}/`)) ? 1 : 0),
  }))
    .filter((x) => x.n >= 2)
    .sort((a, b) => b.n - a.n || (a.i.provider ? -1 : 1) - (b.i.provider ? -1 : 1))
    .slice(0, max)
    .map((x) => x.i);
}
