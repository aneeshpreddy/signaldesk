// Source dossier: the structured, de-duplicated view of a story's reports that the briefing
// generator reads and that the story page numbers its sources by. Pure (no DB, no network).
//
// - Reports are ordered chronologically and grouped into entries: syndicated or re-posted copies
//   of the same report (same/near-same headline or identical description) become one entry with
//   "also carried by", so they are never mistaken for independent confirmation.
// - Publishers are keyed so that "Reuters", "@Reuters" and "Reuters on Bluesky" count once.
import { jaccard, tokens } from "../tokens";
import type { Material } from "./types";

export interface DossierItem {
  id: number;
  kind: "press" | "x" | "bluesky";
  source_name: string;
  title: string;
  snippet: string | null;
  published_at: string;
  url: string;
}

export interface DossierEntry {
  n: number;
  items: DossierItem[]; // chronological; items[0] is the earliest
  publishers: string[]; // distinct publisher display names, earliest first
  description: string; // most informative description among the copies ("" if headline only)
}

export interface Dossier {
  entries: DossierEntry[];
  reportCount: number;
  publisherCount: number;
  materialChars: number;
  material: Material;
}

const PUBLISHER_SUFFIX =
  /\s+(on bluesky|world|business|news|uk|us|international|english|tech|markets|politics|breaking|online|digital)$/;

/** Collapses an outlet's variants (handles, Bluesky mirrors, regional editions) into one key. */
export function publisherKey(name: string): string {
  let k = name.toLowerCase().trim();
  k = k.split(/\s+[-|–—]\s+/)[0]; // "ABC News - Breaking News, Latest News and Videos"
  k = k.replace(/^@/, "").replace(/\.(com|co\.uk|org|net|in)$/, "");
  for (let i = 0; i < 3; i++) k = k.replace(PUBLISHER_SUFFIX, "");
  return k.replace(/[^a-z0-9]+/g, "");
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

function descriptionOf(it: DossierItem): string {
  const sn = (it.snippet ?? "").trim();
  if (sn.length < 40) return "";
  // Drop descriptions that merely repeat the headline.
  const t = new Set(tokens(it.title));
  const d = new Set(tokens(sn));
  if (sn.length <= it.title.length + 25 && jaccard(t, d) > 0.8) return "";
  return sn;
}

export function buildDossier(items: DossierItem[]): Dossier {
  const sorted = [...items].sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at));
  const groups: { items: DossierItem[]; title: Set<string>; descKey: string; titleKey: string }[] = [];
  for (const it of sorted) {
    const tset = new Set(tokens(it.title));
    const desc = descriptionOf(it);
    const descKey = desc.length >= 60 ? norm(desc).slice(0, 80) : "";
    const titleKey = norm(it.title);
    const g = groups.find(
      (g) =>
        g.titleKey === titleKey ||
        // Same description counts only with some headline overlap: outlets reuse stock blurbs.
        (descKey && g.descKey === descKey && jaccard(tset, g.title) >= 0.3) ||
        (tset.size >= 4 && jaccard(tset, g.title) >= 0.7),
    );
    if (g) g.items.push(it);
    else groups.push({ items: [it], title: tset, descKey, titleKey });
  }

  const allKeys = new Set<string>();
  let materialChars = 0;
  const entries: DossierEntry[] = groups.map((g, i) => {
    const seen = new Set<string>();
    const publishers: string[] = [];
    for (const it of g.items) {
      const k = publisherKey(it.source_name);
      allKeys.add(k);
      if (!seen.has(k)) {
        seen.add(k);
        publishers.push(it.source_name.replace(/ on Bluesky$/, ""));
      }
    }
    const description = g.items.map(descriptionOf).sort((a, b) => b.length - a.length)[0] ?? "";
    materialChars += g.items[0].title.length + Math.min(description.length, 600);
    return { n: i + 1, items: g.items, publishers, description };
  });

  const material: Material =
    entries.length <= 1 && materialChars < 450 ? "thin" : entries.length <= 5 || materialChars < 2000 ? "moderate" : "rich";
  return { entries, reportCount: items.length, publisherCount: allKeys.size, materialChars, material };
}

/**
 * Large stories: keep the opening reports, the latest ones, and the most informative of the
 * rest (greedy novelty: entries that add the most words not yet covered). Original numbering kept.
 */
export function selectForPrompt(entries: DossierEntry[], max = 36): DossierEntry[] {
  if (entries.length <= max) return entries;
  const head = entries.slice(0, 5);
  const tail = entries.slice(-12);
  const chosen = new Set([...head, ...tail]);
  const covered = new Set<string>();
  const words = (e: DossierEntry) => new Set(tokens(`${e.items[0].title} ${e.description}`));
  for (const e of chosen) for (const w of words(e)) covered.add(w);
  const middle = entries.slice(5, -12);
  while (chosen.size < max && middle.length) {
    let best = 0;
    let bestScore = -1;
    middle.forEach((e, i) => {
      let s = 0;
      for (const w of words(e)) if (!covered.has(w)) s++;
      if (s > bestScore) { bestScore = s; best = i; }
    });
    const [e] = middle.splice(best, 1);
    chosen.add(e);
    for (const w of words(e)) covered.add(w);
  }
  return entries.filter((e) => chosen.has(e));
}

const KIND: Record<DossierItem["kind"], string> = { press: "article", x: "X post", bluesky: "Bluesky post" };
export const fmtUTC = (iso: string) => new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC";

/** One entry as the model sees it. */
export function renderEntry(e: DossierEntry, isNew = false): string {
  const lead = e.items[0];
  const others = e.publishers.slice(1);
  const also = others.length ? ` · also carried by ${others.slice(0, 6).join(", ")}${others.length > 6 ? ` (+${others.length - 6} more)` : ""}` : "";
  return (
    `[${e.n}] ${fmtUTC(lead.published_at)} · ${e.publishers[0]} (${KIND[lead.kind]})${also}${isNew ? " · NEW since previous briefing" : ""}\n` +
    `Headline: ${lead.title}\n` +
    (e.description ? `Description: ${e.description.slice(0, 600)}` : "(headline only)")
  );
}

/** Target lengths that follow the evidence instead of a fixed word count. */
export function targetWords(d: Dossier): { full: [number, number]; quick: [number, number] } {
  const n = d.entries.length;
  if (d.material === "thin") return { full: [120, 200], quick: [60, 100] };
  if (n <= 2) return { full: [150, 260], quick: [70, 120] };
  if (n <= 5) return { full: [250, 420], quick: [100, 150] };
  if (n <= 15) return { full: [400, 650], quick: [100, 150] };
  return { full: [500, 850], quick: [110, 150] };
}
