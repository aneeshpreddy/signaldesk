// Word tokens for lexical matching (fallback clustering, briefing source de-duplication).
// Pure: safe to import from server components and scripts.

const STOP = new Set(
  ("the a an and or but of to in on for with at by from as is are was were be been has have had it its this that " +
    "these those after over amid says said say new into about than more most will would could can may might not no " +
    "his her their they them he she we you our your who what when where why how which all any some just also up out " +
    "off vs via per report reports reported reporting update updates live latest news breaking today week year")
    .split(" "),
);

export function tokens(text: string): string[] {
  const out: string[] = [];
  for (let w of text.toLowerCase().replace(/[’']s\b/g, "").split(/[^a-z0-9$%.]+/)) {
    w = w.replace(/^[.]+|[.]+$/g, "");
    if (!w || STOP.has(w)) continue;
    if (w.length < 3 && !/\d/.test(w)) continue;
    if (w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    out.push(w);
  }
  return out;
}

/** Jaccard overlap of two token sets. */
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [s, l] = a.size < b.size ? [a, b] : [b, a];
  for (const w of s) if (l.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}
