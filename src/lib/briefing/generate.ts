// Editorial briefing generator: one structured LLM call per story, grounded in its numbered
// source dossier, validated in code, stored with a revision history. Runs in the ingest
// pipeline (a few per run, biggest stories first) and from `npm run briefings`.
import { PIPELINE } from "../config";
import { db } from "../db";
import { GEMINI_MODEL, generateJson, type LlmStats } from "../gemini";
import { buildDossier, renderEntry, selectForPrompt, targetWords, type Dossier, type DossierItem } from "./dossier";
import { SECTION_KEYS, type Briefing, type BriefingSection, type KeyPlayer } from "./types";
import {
  corpusNumbers, dropMetaTalk, dropUncited, dropUnverifiedFigures, hasUncited, sanitizeCites, trimWords, unquoteUnverified, wordCount,
} from "./validate";

export const STORY_MODEL = () => process.env.GEMINI_STORY_MODEL || "gemini-3.5-flash";

interface StoryRow {
  id: string;
  desk: "geo" | "tech";
  category: string | null;
  importance: number;
  headline: string | null;
  summary: string | null;
  topics: string[];
  item_count: number;
  briefing: Briefing | null;
  briefing_version: number;
  briefing_at: string | null;
}

const IMPACT_CATEGORIES = new Set(["US–Iran–Iraq", "Sanctions & Banks", "Energy & Shipping", "Markets & Economy", "Conflict & Security"]);

function guidance(s: StoryRow): string {
  const text = `${s.headline ?? ""} ${s.summary ?? ""} ${(s.topics ?? []).join(" ")}`;
  const g: string[] = [];
  const cat = s.category ?? "";
  if (["US–Iran–Iraq", "Conflict & Security", "Diplomacy"].includes(cat))
    g.push("GEOPOLITICS: prioritise historical context, the countries and political actors involved, diplomatic and conflict developments, sanctions, regional security, international reactions, and economic/financial implications.");
  if (cat === "Sanctions & Banks")
    g.push("SANCTIONS & BANKING: prioritise the measure itself, who is designated or affected, the legal/regulatory basis, compliance exposure for banks and traders, and reactions.");
  if (cat === "Energy & Shipping")
    g.push("ENERGY & SHIPPING: prioritise supply volumes, routes and chokepoints, prices as reported, producers and importers affected (including India where relevant), and shipping/insurance effects.");
  if (cat === "Markets & Economy")
    g.push("MARKETS: prioritise what happened, market background, the indicators reported, company or institutional exposure, investor reactions only where sourced, and economic/regulatory implications.");
  if (/federal reserve|\bfed\b|central bank|interest rate|rate (hike|cut)|ecb|bank of england|\brbi\b|bank of japan/i.test(text))
    g.push("CENTRAL BANK: cover the previous policy position, the latest decision, the official rationale, the inflation/economic indicators cited, and implications for borrowing, lending and markets (as reported).");
  if (s.desk === "tech")
    g.push(cat === "Funding & Deals"
      ? "BUSINESS: prioritise the companies, the transaction or announcement, business background, financial terms as reported, industry consequences and regulatory issues."
      : "TECHNOLOGY & AI: prioritise the announcement, the technical development, the companies involved, the competitive landscape, applications, business implications and regulatory considerations.");
  if (/\bindia|indian\b|new delhi|modi\b/i.test(text))
    g.push("INDIA: include relevant government policy, political and institutional context, economic implications, stakeholders and regional/international connections.");
  if (/climate|temperature|research|scientist|discover|energy transition|renewable/i.test(text))
    g.push("SCIENCE & ENERGY: explain the discovery or development, its scientific or technical background, institutions involved, applications and environmental/energy implications.");
  return g.join("\n") || "GENERAL: explain what happened, who is involved, the background, and why it matters.";
}

const SYSTEM = `You are the senior editor of SignalDesk. You write an editorial briefing that synthesises many news reports about ONE story into a single coherent, well-sourced article, so a reader understands the whole story without opening the sources.

SOURCE MATERIAL
- You receive a numbered SOURCE DOSSIER in chronological order. Syndicated or re-posted copies are merged into one entry; "also carried by" is NOT independent confirmation.
- Most entries are only a headline plus a short publisher description, not the full article. Never imply you read full articles.

GROUNDING AND ATTRIBUTION
- Every factual statement about this story must come from the dossier and end with a citation of the supporting entries, like [3] or [2, 7].
- Attribute claims precisely ("Iran's foreign ministry said…", "Reuters reported… [4]"). Keep apart: confirmed facts, official statements, reported but unconfirmed claims, and analysis attributed to named people or outlets.
- If sources disagree, say so and attribute each version; never silently pick one. The number of reports is not proof.
- Never invent quotes, numbers, dates, casualty figures, decisions, names or events. Use quotation marks ONLY for words that appear verbatim in the dossier.
- In every section except why_it_matters and global_impact, EVERY sentence must end with a citation; a sentence you cannot cite does not belong there.
- Never mention the dossier, entries, your instructions or missing material in the text. If a section has nothing supported to say, omit the section.
- Never attribute motives, intentions or strategy ("in an effort to", "seeking to appease", "a bid to") unless a source states them, and then attribute them.
- No superlatives or characterisations ("turbulent", "sweeping", "world's most valuable") unless they are in the dossier.
- Background: you may add brief, well-established general background that is not in the dossier, only in a section with basis "context". Context may contain only neutral, widely known, verifiable facts (what an organisation is and does, long-standing relationships, well-known earlier events). No evaluations, no causal claims about this story, no citations, no specific figures, nothing about recent events. Your training data may predate these events: if unsure, leave it out.

WRITING
- Neutral, precise, wire-service register. No hype, no filler, nothing generic that could apply to any story.
- Do not repeat a fact across sections. Reconcile the chronology using the timestamps.
- Follow the evidence: reach the target length only if the dossier supports it. Shorter is better than padding.

OUTPUT FIELDS
- quick_brief: a self-contained condensation (not an excerpt): what happened, who is involved, why it matters, the most important immediate consequence. Citations included. No background history.
- sections, in this order, only those the material supports (bigger_picture is required):
  bigger_picture: 1–2 paragraphs: the main event, key actors, place, immediate significance.
  background: what led here (basis "reports" if from the dossier, "context" if general knowledge).
  developments: chronological reconstruction with explicit dates and times from the dossier ("On 9 December…", "By early 10 December (UTC)…").
  now: the latest position from the newest entries, statements, reactions, unresolved issues; separate confirmed from claimed.
  why_it_matters: significance specific to this event.
  global_impact: ONLY if the instructions say to include it. Explain transmission channels and label each point as observed, officially announced, a reported assessment, or a potential implication. Never claim an event caused a decision without a source.
  whats_next: scheduled or pending steps named in the dossier and what remains unresolved. No predictions.
  heading: 2–7 words in sentence case (proper nouns keep their capitals: "Federal Reserve", "Strait of Hormuz"), adapted to this story (e.g. "How the filing unfolded", "Why markets are watching"); not a headline. paragraphs: 1–4 paragraphs of 2–5 sentences.
- key_players: up to 6 central people or institutions: name; role (who they are); position (their documented action or stance in this story, with citation). Empty if not meaningful.
- takeaways: 3–5 distinct, concise takeaways that do not merely repeat the opening.
- uncertainties: what is unconfirmed, disputed or unknown. Empty if nothing.
- new_developments: ONLY when a PREVIOUS BRIEFING is supplied: 1–4 points on what the entries marked NEW add. Otherwise empty.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    quick_brief: { type: "STRING" },
    sections: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          key: { type: "STRING", enum: [...SECTION_KEYS] },
          heading: { type: "STRING" },
          basis: { type: "STRING", enum: ["reports", "context"] },
          paragraphs: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["key", "heading", "basis", "paragraphs"],
      },
    },
    key_players: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { name: { type: "STRING" }, role: { type: "STRING" }, position: { type: "STRING" } },
        required: ["name", "role", "position"],
      },
    },
    takeaways: { type: "ARRAY", items: { type: "STRING" } },
    uncertainties: { type: "ARRAY", items: { type: "STRING" } },
    new_developments: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["quick_brief", "sections", "key_players", "takeaways", "uncertainties", "new_developments"],
};

type Raw = {
  _fallbackReason?: string;
  quick_brief: string;
  sections: BriefingSection[];
  key_players: KeyPlayer[];
  takeaways: string[];
  uncertainties: string[];
  new_developments: string[];
  _model?: string;
};

function buildPrompt(s: StoryRow, d: Dossier, shown: ReturnType<typeof selectForPrompt>, newNs: Set<number>, prev: Briefing | null) {
  const t = targetWords(d);
  const first = d.entries[0]?.items[0].published_at;
  const last = d.entries.at(-1)?.items.at(-1)?.published_at;
  const includeImpact = s.desk === "geo" && IMPACT_CATEGORIES.has(s.category ?? "") && s.importance >= 3 && d.material !== "thin";
  const lines = [
    "STORY METADATA",
    `Working headline: ${s.headline ?? "(none)"}`,
    `Desk: ${s.desk === "geo" ? "Geopolitics & markets" : "AI & technology"} · Category: ${s.category ?? "unknown"} · Topics: ${(s.topics ?? []).join(", ") || "none"}`,
    `First report: ${first ? new Date(first).toISOString().slice(0, 16) : "?"} UTC · Latest report: ${last ? new Date(last).toISOString().slice(0, 16) : "?"} UTC`,
    `Coverage: ${d.reportCount} reports, ${d.entries.length} distinct after merging syndicated copies, ${d.publisherCount} independent publishers.` +
      (shown.length < d.entries.length ? ` You are shown ${shown.length} entries: the first, the latest and the most informative of the rest.` : ""),
    `Material: headlines and short publisher descriptions only (no full article text). Material level: ${d.material}.`,
    "",
    "INSTRUCTIONS FOR THIS STORY",
    `Target length: Full Story ${t.full[0]}–${t.full[1]} words in total across sections; Quick Brief ${t.quick[0]}–${t.quick[1]} words. Shorter if the dossier does not support it.`,
    includeImpact ? "Include global_impact (transmission to oil, shipping, trade, sanctions compliance, banks, currencies, inflation, central banks, India's energy imports or the wider economy, only where the dossier gives a basis)." : "Omit global_impact.",
    guidance(s),
  ];
  if (prev) {
    lines.push(
      "",
      `PREVIOUS BRIEFING (version written ${prev.generated_at.slice(0, 16)} UTC from ${prev.report_count} reports). Keep its established facts unless newer entries contradict them; if they do, explain the change. Update the chronology and current position with the entries marked NEW.`,
      `Previous quick brief: ${prev.quick_brief}`,
      `Previous takeaways: ${prev.takeaways.join(" | ")}`,
    );
  }
  lines.push("", "SOURCE DOSSIER", ...shown.map((e) => renderEntry(e, newNs.has(e.n))));
  return lines.join("\n");
}

/** Validates and cleans one model response. Throws if it is structurally unusable. */
function finalize(raw: Raw, d: Dossier, shownNs: Set<number>, corpus: string, quickMax: number) {
  if (!raw || typeof raw.quick_brief !== "string" || !Array.isArray(raw.sections)) throw new Error("briefing: malformed response");
  const numbers = corpusNumbers(corpus);
  const checks = { invalid_cites: 0, unquoted: 0, dropped_sentences: 0 };
  const clean = (text: string, opts: { cites: boolean }) => {
    let t = (text ?? "").replace(/\s+/g, " ").trim();
    const meta = dropMetaTalk(t);
    checks.dropped_sentences += meta.dropped;
    t = meta.text;
    const c = sanitizeCites(t, opts.cites ? shownNs : new Set());
    checks.invalid_cites += c.invalid;
    const q = unquoteUnverified(c.text, corpus);
    checks.unquoted += q.unquoted;
    const f = dropUnverifiedFigures(q.text, numbers);
    checks.dropped_sentences += f.dropped;
    t = f.text;
    return t;
  };
  const order = new Map(SECTION_KEYS.map((k, i) => [k, i]));
  const seen = new Set<string>();
  const sections = raw.sections
    .filter((s) => order.has(s.key) && !seen.has(s.key) && seen.add(s.key))
    .sort((a, b) => order.get(a.key)! - order.get(b.key)!)
    .map((s) => {
      const basis = s.basis === "context" ? ("context" as const) : ("reports" as const);
      const interpretive = s.key === "why_it_matters" || s.key === "global_impact";
      // Context paragraphs carry no citations by design.
      let paragraphs = (s.paragraphs ?? []).map((p) => clean(p, { cites: basis === "reports" }));
      let analysis = false;
      if (basis === "reports" && interpretive) {
        // Interpretation is allowed here, but labelled as SignalDesk analysis when not fully cited.
        analysis = paragraphs.some(hasUncited);
      } else if (basis === "reports") {
        paragraphs = paragraphs.map((p) => {
          const r = dropUncited(p);
          checks.dropped_sentences += r.dropped;
          return r.text;
        });
      }
      paragraphs = paragraphs.filter((p) => wordCount(p) >= 6);
      return { key: s.key, heading: (s.heading ?? "").trim().slice(0, 80), basis, ...(analysis ? { analysis } : {}), paragraphs };
    })
    .filter((s) => s.paragraphs.length);
  if (!sections.some((s) => s.key === "bigger_picture")) throw new Error("briefing: missing bigger_picture");
  const quickClean = clean(raw.quick_brief, { cites: true });
  const quickCited = dropUncited(quickClean);
  // Drop a trailing uncited generic sentence, unless that would gut the brief.
  const quick = trimWords(wordCount(quickCited.text) >= 30 ? quickCited.text : quickClean, quickMax);
  if (wordCount(quick) < 30) throw new Error("briefing: quick brief too short");
  const list = (xs: string[] | undefined, max: number) => (xs ?? []).map((x) => clean(x, { cites: true })).filter((x) => wordCount(x) >= 3).slice(0, max);
  const key_players = (raw.key_players ?? []).slice(0, 6).map((p) => ({
    name: (p.name ?? "").trim().slice(0, 80),
    role: clean(p.role, { cites: false }),
    position: clean(p.position, { cites: true }),
  })).filter((p) => p.name && p.position);
  const full = sections.reduce((n, s) => n + s.paragraphs.reduce((m, p) => m + wordCount(p), 0), 0);
  return {
    quick_brief: quick,
    sections,
    key_players,
    takeaways: list(raw.takeaways, 5),
    uncertainties: list(raw.uncertainties, 5),
    new_developments: list(raw.new_developments, 4),
    words: { quick: wordCount(quick), full },
    checks,
  };
}

const ITEM_COLS = "id, kind, source_name, title, snippet, published_at, url";

/** Builds, generates, validates and stores one story's briefing. Returns false when skipped as too thin. */
export async function writeBriefing(
  s: StoryRow,
  stats: LlmStats,
  /** dryRun: build and validate the briefing, hand it to the callback, and write nothing (for checks). */
  opts: { asOf?: Date; dryRun?: (b: Briefing) => void } = {},
): Promise<"written" | "thin"> {
  const sql = db();
  const rows = (await sql.query(
    `select ${ITEM_COLS} from items where cluster_id = $1 ${opts.asOf ? "and published_at <= $2" : ""} order by published_at`,
    opts.asOf ? [Number(s.id), opts.asOf.toISOString()] : [Number(s.id)],
  )) as (Omit<DossierItem, "id"> & { id: string })[];
  const items: DossierItem[] = rows.map((r) => ({ ...r, id: Number(r.id), published_at: new Date(r.published_at).toISOString() }));
  const d = buildDossier(items);
  if (!d.entries.length) return "thin";
  if (d.material === "thin" && s.importance < 4) {
    if (opts.dryRun) return "thin";
    await sql`update clusters set briefing_item_count = ${items.length} where id = ${Number(s.id)}`;
    return "thin";
  }
  const prev = s.briefing && !opts.asOf ? s.briefing : null;
  const prevIds = new Set((prev?.sources ?? []).flatMap((x) => x.ids));
  const newNs = new Set(prev ? d.entries.filter((e) => e.items.some((it) => !prevIds.has(it.id))).map((e) => e.n) : []);
  const shown = selectForPrompt(d.entries);
  const shownNs = new Set(shown.map((e) => e.n));
  const corpus = shown.map((e) => `${e.items.map((i) => i.title).join(" ")} ${e.description}`).join("\n");
  const prompt = buildPrompt(s, d, shown, newNs, prev);
  const t = targetWords(d);

  let out: ReturnType<typeof finalize> | null = null;
  let model = STORY_MODEL();
  let lastErr: unknown;
  let fallbackNote: string | undefined;
  for (let attempt = 0; attempt < 2 && !out; attempt++) {
    try {
      const raw = await generateJson<Raw>(SYSTEM, prompt, SCHEMA, stats, {
        model: attempt === 0 ? STORY_MODEL() : GEMINI_MODEL(),
        fallback: GEMINI_MODEL(),
        fallbackOnQuota: true,
        maxOutputTokens: 8192,
        temperature: 0.3,
      });
      model = raw._model ?? model;
      if (raw._fallbackReason) fallbackNote = raw._fallbackReason;
      out = finalize(raw, d, shownNs, corpus, t.quick[1] + 40);
    } catch (e) {
      lastErr = e;
    }
  }
  if (!out) throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));

  const briefing: Briefing = {
    v: 1,
    ...out,
    // Only meaningful when reports actually arrived since the previous version.
    new_developments: prev && newNs.size ? out.new_developments : [],
    sources: d.entries.map((e) => ({ n: e.n, ids: e.items.map((i) => i.id) })),
    new_sources: [...newNs],
    report_count: d.reportCount,
    entry_count: d.entries.length,
    publisher_count: d.publisherCount,
    entries_used: shown.length,
    material: d.material,
    model,
    ...(fallbackNote ? { fallback_reason: fallbackNote } : {}),
    generated_at: new Date().toISOString(),
  };
  if (opts.dryRun) {
    opts.dryRun(briefing);
    return "written";
  }
  const version = s.briefing_version + 1;
  await sql`
    update clusters set briefing = ${JSON.stringify(briefing)}::jsonb, briefing_version = ${version}, briefing_at = now(),
      briefing_item_count = ${items.length}, briefing_attempts = 0, briefing_error = null
    where id = ${Number(s.id)}`;
  await sql`
    insert into briefing_revisions (cluster_id, version, item_count, model, reason, briefing)
    values (${Number(s.id)}, ${version}, ${items.length}, ${model}, ${prev ? (newNs.size ? "update" : "refresh") : "initial"}, ${JSON.stringify(briefing)}::jsonb)`;
  return "written";
}

const STORY_COLS = `id, desk, category, importance, headline, summary, topics, item_count, briefing, briefing_version, briefing_at`;

/**
 * Pipeline step. New stories first, then stories whose coverage grew meaningfully
 * (>= 2 more reports and >= 20%, at least 30 min after the previous version).
 */
export async function writeBriefings(
  stats: LlmStats,
  errors: string[],
  opts: { limit: number; deadline: number; ids?: number[]; asOf?: Date },
): Promise<{ written: number; thin: number; failed: number }> {
  const sql = db();
  const res = { written: 0, thin: 0, failed: 0 };
  let budget = opts.limit;
  if (!opts.ids) {
    const [{ n }] = (await sql`select count(*)::int as n from briefing_revisions where created_at > now() - interval '24 hours'`) as { n: number }[];
    budget = Math.min(budget, PIPELINE.maxBriefingsPerDay - n);
    if (budget <= 0) return res;
  }
  const due = (opts.ids
    ? await sql.query(`select ${STORY_COLS} from clusters where id = any($1::bigint[])`, [opts.ids])
    : await sql.query(
        `select ${STORY_COLS} from clusters
         where relevant and triaged and summarized_at is not null and merged_into is null
           and last_item_at > now() - interval '36 hours' and briefing_attempts < 3
           and ((briefing is null and item_count > briefing_item_count)
             or (briefing is not null and briefing_at < now() - interval '30 minutes'
                 and item_count >= briefing_item_count + greatest(2, ceil(briefing_item_count * 0.2))))
         order by (briefing is null) desc, importance desc, source_count desc, last_item_at desc
         limit $1`,
        [budget],
      )) as StoryRow[];
  for (const s of due) {
    if (Date.now() > opts.deadline) break;
    try {
      const r = await writeBriefing(s, stats, { asOf: opts.asOf });
      res[r]++;
    } catch (e) {
      res.failed++;
      const msg = (e as Error).message.slice(0, 300);
      errors.push(`[briefing #${s.id}] ${msg}`);
      await sql`update clusters set briefing_attempts = briefing_attempts + 1, briefing_error = ${msg} where id = ${Number(s.id)}`;
      if (/LLM unavailable|Gemini 429/.test(msg)) break; // every model in the chain is rate-limited: stop for this run
    }
  }
  return res;
}
