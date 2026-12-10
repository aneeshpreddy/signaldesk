// Post-generation checks. The model is instructed to cite, quote verbatim and never invent
// figures; these functions enforce it on the output instead of trusting it. Pure.

export const wordCount = (s: string) => (s.match(/\S+/g) ?? []).length;

/** Keeps only citations to entries the model was actually shown; drops empty brackets. */
export function sanitizeCites(text: string, valid: Set<number>): { text: string; invalid: number } {
  let invalid = 0;
  const out = text.replace(/\s*\[(\d+(?:\s*[,–-]\s*\d+)*)\]/g, (_m, inner: string) => {
    const nums: number[] = [];
    for (const part of inner.split(/\s*,\s*/)) {
      const range = part.split(/\s*[–-]\s*/).map(Number);
      if (range.length === 2 && range[1] >= range[0] && range[1] - range[0] < 10)
        for (let k = range[0]; k <= range[1]; k++) nums.push(k);
      else nums.push(Number(part));
    }
    const keep = [...new Set(nums)].filter((n) => valid.has(n));
    invalid += nums.length - keep.length;
    return keep.length ? ` [${keep.join(", ")}]` : "";
  });
  return { text: out, invalid };
}

const squash = (s: string) =>
  s.toLowerCase().replace(/[“”«»„"]/g, '"').replace(/[‘’]/g, "'").replace(/[^a-z0-9$%'" ]+/g, " ").replace(/\s+/g, " ").trim();

/** Quotation marks are allowed only around wording that appears verbatim in the sources. */
export function unquoteUnverified(text: string, corpus: string): { text: string; unquoted: number } {
  const hay = squash(corpus);
  let unquoted = 0;
  const check = (m: string, inner: string) => {
    if (hay.includes(squash(inner))) return m;
    unquoted++;
    return inner;
  };
  const out = text
    .replace(/[“"]([^”"]{12,}?)[”"]/g, (m, inner: string) => check(m, inner))
    // Single quotes, without touching apostrophes: the quote must open after a space/bracket and close before punctuation/space.
    .replace(/(^|[\s(])[‘']([^‘’']{12,}?)[’'](?=[\s.,;:!?)\]]|$)/g, (m, pre: string, inner: string) => {
      const r = check(m.slice(pre.length), inner);
      return pre + r;
    });
  return { text: out, unquoted };
}

const FIGURE = /(?:[$€£¥₹]\s?\d[\d,]*(?:\.\d+)?\s?(?:trillion|billion|million|bn|mn|tn|[kmbt])?\b)|(?:\b\d[\d,]*(?:\.\d+)?\s?(?:%|percent\b|per cent\b|trillion\b|billion\b|million\b|bn\b|mn\b))/gi;
const bareNumber = (fig: string) => (fig.match(/\d[\d,]*(?:\.\d+)?/)?.[0] ?? "").replace(/,/g, "");

/** Numbers that appear anywhere in the sources (commas stripped), for figure checks. */
export function corpusNumbers(corpus: string): Set<string> {
  const s = new Set<string>();
  for (const m of corpus.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const n = m[0].replace(/,/g, "");
    s.add(n);
    if (n.includes(".")) s.add(String(Number(n))); // 1.50 -> 1.5
  }
  return s;
}

/**
 * Drops sentences that state a money / percentage / large-quantity figure whose number does not
 * occur anywhere in the sources. Lenient on formatting ($189m vs $189 million), strict on invention.
 */
export function dropUnverifiedFigures(paragraph: string, numbers: Set<string>): { text: string; dropped: number } {
  const sentences = paragraph.split(/(?<=[.!?])\s+(?=[A-Z“"(\[])/);
  let dropped = 0;
  const kept = sentences.filter((s) => {
    const figs = s.match(FIGURE) ?? [];
    const ok = figs.every((f) => {
      const n = bareNumber(f);
      return !n || numbers.has(n) || numbers.has(String(Number(n)));
    });
    if (!ok) dropped++;
    return ok;
  });
  return { text: kept.join(" ").trim(), dropped };
}

/** Trims to at most `max` words at a sentence boundary. */
export function trimWords(text: string, max: number): string {
  if (wordCount(text) <= max) return text;
  const sentences = text.split(/(?<=[.!?])\s+/);
  let out = "";
  for (const s of sentences) {
    if (wordCount(out + " " + s) > max) break;
    out = out ? `${out} ${s}` : s;
  }
  return out || text.split(/\s+/).slice(0, max).join(" ") + "…";
}

const SENTENCE_SPLIT = /(?<=[.!?])\s+(?=[A-Z“"‘'(\[])/;
const hasCite = (s: string) => /\[\d+(?:,\s*\d+)*\]/.test(s);

/**
 * In sections that must be grounded in the reports: keeps a sentence only if it is cited, or if a
 * later sentence in the same paragraph is (a citation closing a run of sentences covers them).
 */
export function dropUncited(paragraph: string): { text: string; dropped: number } {
  const sentences = paragraph.split(SENTENCE_SPLIT);
  let lastCited = -1;
  sentences.forEach((s, i) => { if (hasCite(s)) lastCited = i; });
  const kept = sentences.filter((_, i) => i <= lastCited);
  return { text: kept.join(" ").trim(), dropped: sentences.length - kept.length };
}

/** True if the paragraph has a sentence that no citation covers (i.e. interpretation). */
export function hasUncited(paragraph: string): boolean {
  return dropUncited(paragraph).dropped > 0;
}

/** Removes sentences that leak the prompt's machinery to readers ("the dossier", "entries marked NEW"). */
export function dropMetaTalk(paragraph: string): { text: string; dropped: number } {
  const sentences = paragraph.split(SENTENCE_SPLIT);
  const kept = sentences.filter((s) => !/\bdossier\b|\bentr(?:y|ies) (?:marked|provided|shown|given)\b|\bmarked new\b|\b(?:provided|available|supplied) (?:reports|sources|material) (?:do not|does not|don't|contain|lack|offer no)\b/i.test(s));
  return { text: kept.join(" ").trim(), dropped: sentences.length - kept.length };
}
