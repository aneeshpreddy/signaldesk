import { refreshMarkets } from "../market/service";
import { classifyPending, syncTaxonomy } from "./classifyStories";
import { DESKS, PIPELINE, type Desk } from "../config";
import { db } from "../db";
import { cosine, embed, generateJson, LlmStats, normalize } from "../gemini";
import { fetchBluesky } from "../sources/bluesky";
import { fetchFeeds } from "../sources/rss";
import type { ConnectorResult, RawItem } from "../sources/types";
import { fetchX } from "../sources/x";
import { truncate } from "../text";
import { consolidate } from "./consolidate";
import { backfillCentroids, clusterWithoutEmbeddings } from "./fallback";
import { writeBriefings } from "../briefing/generate";
import { normalizeTopics, tagTopics, TOPIC_RULES } from "./enrich";
import { resolveImages, type ImageRunStats } from "../images/resolve";

// One ingestion cycle:
//   fetch (RSS + Google News + Bluesky + X) -> drop stale / already-seen
//   -> embed -> greedy clustering (auto-merge above a high cosine threshold,
//      ask the LLM to confirm the grey zone) -> LLM relevance triage
//   -> batched LLM synthesis of each changed story.

export interface RunResult {
  runId?: number;
  status: string;
  fetched: number;
  newItems: number;
  newClusters: number;
  merged: number;
  triaged: number;
  summarized: number;
  llmCalls: number;
  ms: number;
  connectors: Record<string, Omit<ConnectorResult, "items"> & { count: number }>;
  errors: string[];
  enrich?: { topics: number };
  images?: ImageRunStats;
  consolidated?: { checked: number; merged: number };
  fallback?: { placed: number; created: number; joined: number; centroids: number };
  briefings?: { written: number; thin: number; failed: number };
  classified?: number;
  market?: string[];
}

const TIME_BUDGET_MS = 230_000; // stay well inside Vercel's 300 s limit

const round = (v: number[]) => v.map((x) => Math.round(x * 1e4) / 1e4);

async function acquireLock(holder: string): Promise<boolean> {
  const rows = await db()`
    update ingest_lock set locked_until = now() + interval '5 minutes', holder = ${holder}
    where id = 1 and locked_until < now() returning id`;
  return rows.length > 0;
}

async function releaseLock() {
  await db()`update ingest_lock set locked_until = now() where id = 1`;
}

export async function runIngest(trigger: string, opts: { summaryLimit?: number; briefingLimit?: number } = {}): Promise<RunResult> {
  const t0 = Date.now();
  const sql = db();
  const result: RunResult = {
    status: "ok", fetched: 0, newItems: 0, newClusters: 0, merged: 0, triaged: 0,
    summarized: 0, llmCalls: 0, ms: 0, connectors: {}, errors: [],
  };

  if (!(await acquireLock(trigger))) {
    result.status = "skipped";
    result.errors.push("another ingestion run is in progress");
    return result;
  }

  const [run] = await sql`insert into ingest_runs (trigger) values (${trigger}) returning id`;
  const runId = Number(run.id);
  result.runId = runId;
  const stats = new LlmStats();

  try {
    // ---------- 1. Fetch ----------
    const named: [string, Promise<ConnectorResult>][] = [
      ["rss", fetchFeeds()],
      ["bluesky", fetchBluesky()],
      ["x", fetchX()],
    ];
    const settled = await Promise.all(named.map(([, p]) => p.catch((e) => ({ items: [], ok: 0, failed: 1, errors: [String(e)], ms: 0 }) as ConnectorResult)));
    const all: RawItem[] = [];
    named.forEach(([name], i) => {
      const r = settled[i];
      const { items, ...meta } = r;
      result.connectors[name] = { ...meta, count: items.length };
      all.push(...items);
      for (const e of r.errors) result.errors.push(`[${name}] ${e}`);
    });
    result.fetched = all.length;

    // ---------- 2. Freshness + in-batch dedupe ----------
    const now = Date.now();
    const seenUid = new Set<string>();
    const seenTitle = new Set<string>();
    const fresh = all.filter((it) => {
      if (!it.publishedAt || Number.isNaN(it.publishedAt.getTime())) return false;
      if (it.publishedAt.getTime() > now) it.publishedAt = new Date(now);
      if (now - it.publishedAt.getTime() > PIPELINE.maxItemAgeHours * 3600e3) return false;
      const tkey = `${it.sourceName}|${it.title.toLowerCase().replace(/\W+/g, " ").trim()}`;
      if (seenUid.has(it.uid) || seenTitle.has(tkey)) return false;
      seenUid.add(it.uid);
      seenTitle.add(tkey);
      return true;
    });

    // ---------- 3. Insert, keeping only rows we have never seen ----------
    const inserted = fresh.length
      ? ((await sql.query(
          `insert into items (uid, kind, connector, source_name, url, title, snippet, published_at, desk, run_id, image_url, image_kind, link_url)
           select u, k, c, s, l, t, sn, p, d, $10, im, ik, lu from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[],
             $6::text[], $7::text[], $8::timestamptz[], $9::text[], $11::text[], $12::text[], $13::text[]) as x(u, k, c, s, l, t, sn, p, d, im, ik, lu)
           on conflict (uid) do update set image_url = coalesce(items.image_url, excluded.image_url),
             image_kind = coalesce(items.image_kind, excluded.image_kind), link_url = coalesce(items.link_url, excluded.link_url)
             where (items.image_url is null and excluded.image_url is not null) or (items.link_url is null and excluded.link_url is not null)
           returning id, (xmax = 0) as inserted`,
          [
            fresh.map((i) => i.uid), fresh.map((i) => i.kind), fresh.map((i) => i.connector),
            fresh.map((i) => i.sourceName), fresh.map((i) => i.url), fresh.map((i) => i.title),
            fresh.map((i) => i.snippet), fresh.map((i) => i.publishedAt!.toISOString()),
            fresh.map((i) => i.desk), runId, fresh.map((i) => i.imageUrl ?? null),
            fresh.map((i) => i.imageKind ?? null), fresh.map((i) => i.linkUrl ?? null),
          ],
        )) as { id: string; inserted: boolean }[])
      : [];
    // Upserts that only backfilled an image are not new items.
    result.newItems = inserted.filter((r) => r.inserted).length;

    // ---------- 4. Embed + cluster ----------
    // Work queue = every fresh item not yet in a story (not just this run's inserts),
    // so items left over by a quota hit or timeout are picked up next time.
    // Newest first, so a backlog never delays breaking news; clustered oldest-first.
    const queued = (await sql`
      select id, title, coalesce(snippet, '') as snippet, published_at, desk, embedding from items
      where cluster_id is null and published_at > now() - make_interval(hours => ${PIPELINE.maxItemAgeHours})
      order by published_at desc limit ${PIPELINE.maxEmbedPerRun}
    `) as { id: string; title: string; snippet: string; published_at: string; desk: Desk; embedding: number[] | null }[];
    let queue = queued.map((r) => ({
      id: Number(r.id), title: r.title, snippet: r.snippet, desk: r.desk,
      publishedAt: new Date(r.published_at), vec: r.embedding ? r.embedding.map(Number) : null,
    }));
    // Embed only what has no stored vector, and persist vectors immediately so a later
    // failure in this run never spends the same quota twice.
    const need = queue.filter((q) => !q.vec);
    let embedBlocked = false; // any embedding quota hit this run
    let embedDailyOut = false; // the per-day quota specifically: won't recover for hours
    if (need.length) {
      const got = await embed(need.map((i) => truncate(`${i.title}. ${i.snippet}`, 700)), PIPELINE.embedDim, stats, {
        batch: PIPELINE.embedBatch,
      });
      need.slice(0, got.length).forEach((q, k) => (q.vec = got[k]));
      const embedErrors = stats.errors.splice(0);
      embedBlocked = embedErrors.length > 0;
      embedDailyOut = embedErrors.some((e) => /PerDay/i.test(e));
      for (const e of embedErrors) result.errors.push(`[embed] ${e}`);
      if (got.length)
        await sql.query(
          `update items i set embedding = array(select jsonb_array_elements_text(x.e)::real)
           from jsonb_to_recordset($1::jsonb) as x(id bigint, e jsonb) where i.id = x.id`,
          [JSON.stringify(need.slice(0, got.length).map((q) => ({ id: q.id, e: round(q.vec!) })))],
        );
    }
    queue = queue.filter((q) => q.vec).sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());
    if (queue.length) {
      const active = (await sql`
        select c.id, c.centroid, c.item_count,
          coalesce(c.headline, (select title from items where cluster_id = c.id order by published_at limit 1)) as title
        from clusters c
        where c.last_item_at > now() - make_interval(hours => ${PIPELINE.clusterWindowHours}) and c.centroid is not null
      `) as { id: string; centroid: number[]; item_count: number; title: string }[];

      type Work = { key: number; id?: number; centroid: number[]; n: number; title: string; itemIds: number[]; isNew: boolean };
      const clusters: Work[] = active.map((c, i) => ({
        key: i, id: Number(c.id), centroid: c.centroid.map(Number), n: c.item_count, title: c.title, itemIds: [], isNew: false,
      }));
      const addTo = (w: Work, itemId: number, v: number[]) => {
        w.centroid = normalize(w.centroid.map((x, k) => x * w.n + v[k]));
        w.n += 1;
        w.itemIds.push(itemId);
      };
      const createCluster = (itemId: number, v: number[], title: string) => {
        clusters.push({ key: clusters.length, centroid: v, n: 1, title, itemIds: [itemId], isNew: true });
      };

      const greyZone: { idx: number; cluster: Work; sim: number }[] = [];
      queue.forEach((it, idx) => {
        const v = it.vec!;
        let best: Work | null = null;
        let bestSim = -1;
        for (const c of clusters) {
          const s = cosine(v, c.centroid);
          if (s > bestSim) { bestSim = s; best = c; }
        }
        if (best && bestSim >= PIPELINE.mergeAuto) addTo(best, it.id, v);
        else if (best && bestSim >= PIPELINE.mergeAsk) greyZone.push({ idx, cluster: best, sim: bestSim });
        else createCluster(it.id, v, it.title);
      });

      // LLM validation of grey-zone pairs (batched).
      for (let i = 0; i < greyZone.length; i += 40) {
        const batch = greyZone.slice(i, i + 40);
        let verdicts: Record<number, boolean> = {};
        if (Date.now() - t0 < TIME_BUDGET_MS) {
          try {
            const res = await generateJson<{ pairs: { i: number; same: boolean }[] }>(
              "You decide whether two news items report the SAME specific real-world event or development " +
                "(same actors, same action, same moment). Related-but-different events are NOT the same.",
              batch
                .map((g, j) => `#${j}\nA: ${queue[g.idx].title}\nB: ${g.cluster.title}`)
                .join("\n\n"),
              {
                type: "OBJECT",
                properties: { pairs: { type: "ARRAY", items: { type: "OBJECT", properties: { i: { type: "INTEGER" }, same: { type: "BOOLEAN" } }, required: ["i", "same"] } } },
                required: ["pairs"],
              },
              stats,
            );
            verdicts = Object.fromEntries(res.pairs.map((p) => [p.i, p.same]));
          } catch (e) {
            result.errors.push(`[verify] ${(e as Error).message}`);
          }
        }
        batch.forEach((g, j) => {
          const it = queue[g.idx];
          if (verdicts[j]) addTo(g.cluster, it.id, it.vec!);
          else createCluster(it.id, it.vec!, it.title);
        });
      }

      // ---------- 5. Persist clusters + assignments ----------
      const created = clusters.filter((c) => c.isNew);
      if (created.length) {
        const ids = (await sql`select nextval('clusters_id_seq') as id from generate_series(1, ${created.length})`) as { id: string }[];
        created.forEach((c, i) => (c.id = Number(ids[i].id)));
        await sql.query(
          `insert into clusters (id, desk, centroid)
           select r.id, r.desk, array(select jsonb_array_elements_text(r.c)::real)
           from jsonb_to_recordset($1::jsonb) as r(id bigint, desk text, c jsonb)`,
          [JSON.stringify(created.map((c) => ({ id: c.id, desk: queue.find((n) => n.id === c.itemIds[0])!.desk, c: round(c.centroid) })))],
        );
      }
      const updated = clusters.filter((c) => !c.isNew && c.itemIds.length);
      if (updated.length) {
        await sql.query(
          `update clusters c set centroid = array(select jsonb_array_elements_text(r.c)::real)
           from jsonb_to_recordset($1::jsonb) as r(id bigint, c jsonb) where c.id = r.id`,
          [JSON.stringify(updated.map((c) => ({ id: c.id, c: round(c.centroid) })))],
        );
      }
      const pairs = clusters.flatMap((c) => c.itemIds.map((iid) => [iid, c.id!] as const));
      await sql.query(
        `update items i set cluster_id = v.c from unnest($1::bigint[], $2::bigint[]) as v(id, c) where i.id = v.id`,
        [pairs.map((p) => p[0]), pairs.map((p) => p[1])],
      );
      const touched = [...created, ...updated].map((c) => c.id!);
      await refreshClusterStats(touched);
      result.newClusters = created.length;
      result.merged = queue.length - created.length;
    }

    // ---------- 5a. No-embedding fallback (quota exhausted) + centroid backfill ----------
    if (Date.now() - t0 < TIME_BUDGET_MS) {
      // Gemini doesn't always name the per-day quota when it is the one exhausted, so two
      // consecutive runs blocked on embeddings also count as an outage, not a blip.
      let outage = embedDailyOut;
      if (embedBlocked && !outage) {
        const [prev] = await sql`
          select errors::text as e from ingest_runs where id < ${runId} and finished_at is not null order by id desc limit 1`;
        outage = /Embed|\[embed\]/.test(String(prev?.e ?? ""));
      }
      const fb = await clusterWithoutEmbeddings(stats, result.errors, refreshClusterStats, {
        force: outage,
        deadline: t0 + TIME_BUDGET_MS - 60_000,
      });
      let centroids = 0;
      if (!embedBlocked && Date.now() - t0 < TIME_BUDGET_MS) centroids = await backfillCentroids(stats, result.errors);
      if (fb.placed || centroids) result.fallback = { ...fb, centroids };
      result.newClusters += fb.created;
      result.merged += fb.joined;
    }

    // ---------- 5b. Consolidate stories that split across runs ----------
    if (Date.now() - t0 < TIME_BUDGET_MS) result.consolidated = await consolidate(stats, result.errors, refreshClusterStats);

    // ---------- 6. Relevance triage ----------
    if (Date.now() - t0 < TIME_BUDGET_MS) result.triaged = await triage(stats, result.errors, t0);

    // ---------- 7. Summaries ----------
    if (Date.now() - t0 < TIME_BUDGET_MS)
      result.summarized = await summarize(stats, result.errors, t0, opts.summaryLimit ?? PIPELINE.maxSummariesPerRun);

    // ---------- 7b. Editorial briefings (Quick Brief + Full Story), biggest stories first ----------
    if (Date.now() - t0 < TIME_BUDGET_MS - 40_000)
      result.briefings = await writeBriefings(stats, result.errors, {
        limit: opts.briefingLimit ?? PIPELINE.maxBriefingsPerRun,
        deadline: t0 + TIME_BUDGET_MS - 40_000,
      });

    // ---------- 8. Enrichment: topic backfill ----------
    const enrich = { topics: 0 };
    if (Date.now() - t0 < TIME_BUDGET_MS) enrich.topics = await tagTopics(stats, result.errors);
    result.enrich = enrich;

    // ---------- 9. Taxonomy: desks, subcategories and countries (pure TS, no LLM) ----------
    try {
      await syncTaxonomy();
      result.classified = await classifyPending(result.errors, { limit: 400 });
    } catch (e) {
      result.errors.push(`[classify] ${(e as Error).message}`);
    }

    // ---------- 9b. Story images: extract, validate, store (after classification, which sets the desk
    // used for licensed fallbacks). A bounded batch per run; failures retry with backoff. ----------
    const imgBudget = Math.min(45_000, TIME_BUDGET_MS + 35_000 - (Date.now() - t0));
    if (imgBudget > 8_000) {
      try {
        const im = await resolveImages({ trigger: "ingest", limit: 40, budgetMs: imgBudget });
        result.images = im;
        result.errors.push(...im.errors.slice(0, 5));
      } catch (e) {
        result.errors.push(`[images] ${(e as Error).message}`);
      }
    }

    // ---------- 10. Market data (verified providers only; each refreshes on its own interval) ----------
    try {
      const m = await refreshMarkets();
      result.market = m.refreshed;
      result.errors.push(...m.errors);
    } catch (e) {
      result.errors.push(`[market] ${(e as Error).message}`);
    }
  } catch (e) {
    result.status = "error";
    result.errors.push(`[fatal] ${(e as Error).stack ?? e}`);
  } finally {
    result.llmCalls = stats.calls + stats.embedCalls;
    result.ms = Date.now() - t0;
    if (result.status !== "error" && result.errors.length) result.status = "partial";
    const connectors = {
      ...result.connectors,
      _llm: { calls: stats.calls, embedCalls: stats.embedCalls, triaged: result.triaged },
      ...(result.enrich ? { _enrich: result.enrich } : {}),
      ...(result.images ? { _images: { processed: result.images.processed, valid: result.images.valid, failed: result.images.failed, stock: result.images.stock } } : {}),
      ...(result.consolidated ? { _consolidated: result.consolidated } : {}),
      ...(result.fallback ? { _fallback: result.fallback } : {}),
      ...(result.briefings ? { _briefings: result.briefings } : {}),
      ...(result.classified != null ? { _classified: result.classified } : {}),
      ...(result.market?.length ? { _market: result.market } : {}),
    };
    await sql`
      update ingest_runs set finished_at = now(), status = ${result.status}, fetched = ${result.fetched},
        new_items = ${result.newItems}, new_clusters = ${result.newClusters}, merged = ${result.merged},
        llm_calls = ${result.llmCalls}, summarized = ${result.summarized}, duration_ms = ${result.ms},
        connectors = ${JSON.stringify(connectors)}::jsonb, errors = ${JSON.stringify(result.errors.slice(0, 50))}::jsonb
      where id = ${runId}`;
    await releaseLock();
  }
  return result;
}

export async function refreshClusterStats(ids: number[]) {
  if (!ids.length) return;
  await db().query(
    `update clusters c set
       item_count = s.n, source_count = s.src, x_count = s.nx,
       first_published_at = s.first, last_item_at = s.last, origin = s.origin,
       needs_summary = c.relevant, updated_at = now()
     from (
       select cluster_id, count(*) n, count(distinct source_name) src, count(*) filter (where kind = 'x') nx,
              min(published_at) first, max(published_at) last,
              (array_agg(kind order by published_at))[1] origin
       from items where cluster_id = any($1::bigint[]) group by cluster_id
     ) s
     where c.id = s.cluster_id`,
    [ids],
  );
}

const deskScope = Object.entries(DESKS)
  .map(([k, d]) => `- "${k}" (${d.label}): ${d.blurb}`)
  .join("\n");

async function triage(stats: LlmStats, errors: string[], t0: number): Promise<number> {
  const sql = db();
  const rows = (await sql`
    select c.id, c.desk,
      (select string_agg(distinct source_name, ', ') from items where cluster_id = c.id) as sources,
      (select title from items where cluster_id = c.id order by published_at limit 1) as title
    from clusters c where not c.triaged and c.last_item_at > now() - interval '36 hours'
    order by c.source_count desc, c.last_item_at desc limit 360`) as { id: string; desk: Desk; sources: string; title: string }[];
  let done = 0;
  for (let i = 0; i < rows.length; i += 60) {
    if (Date.now() - t0 > TIME_BUDGET_MS) break;
    const batch = rows.slice(i, i + 60);
    try {
      const res = await generateJson<{ results: { id: number; relevant: boolean; desk: string }[] }>(
        `You are the triage editor of SignalDesk, a news site with exactly two desks:\n${deskScope}\n` +
          `For each headline decide if it belongs on SignalDesk and, if so, which desk. Relevant for "geo": US/Iran/Iraq/Israel/Gulf ` +
          `geopolitics, Middle East conflict, sanctions, central banks, banking and financial regulation, energy/oil/shipping, ` +
          `global macro and markets. Relevant for "tech": AI labs and models, AI products, chips/semiconductors, big tech, ` +
          `startup funding, tech policy. NOT relevant: sports, celebrity, lifestyle, local crime, weather, product deals/reviews, ` +
          `minor company news unrelated to the desks. Be selective: when in doubt, mark not relevant.`,
        batch.map((r) => `id=${r.id} [${r.sources}] ${r.title}`).join("\n"),
        {
          type: "OBJECT",
          properties: {
            results: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: { id: { type: "INTEGER" }, relevant: { type: "BOOLEAN" }, desk: { type: "STRING", enum: ["geo", "tech"] } },
                required: ["id", "relevant", "desk"],
              },
            },
          },
          required: ["results"],
        },
        stats,
      );
      const valid = new Set(batch.map((b) => Number(b.id)));
      const updates = res.results.filter((r) => valid.has(Number(r.id)));
      if (updates.length) {
        await sql.query(
          `update clusters c set triaged = true, relevant = r.relevant, desk = r.desk,
             needs_summary = r.relevant
           from jsonb_to_recordset($1::jsonb) as r(id bigint, relevant boolean, desk text) where c.id = r.id`,
          [JSON.stringify(updates)],
        );
      }
      done += updates.length;
    } catch (e) {
      errors.push(`[triage] ${(e as Error).message}`);
      break;
    }
  }
  return done;
}

interface Synth {
  id: number;
  headline: string;
  summary: string;
  bullets: string[];
  impact: string;
  category: string;
  importance: number;
  topics: string[];
}

async function summarize(stats: LlmStats, errors: string[], t0: number, limit: number): Promise<number> {
  const sql = db();
  const clusters = (await sql`
    select id, desk from clusters
    where needs_summary and relevant and triaged
    order by (summarized_at is null) desc, source_count desc, last_item_at desc
    limit ${limit}`) as { id: string; desk: Desk }[];
  if (!clusters.length) return 0;

  const items = (await sql`
    select cluster_id, source_name, kind, title, snippet, published_at
    from items where cluster_id = any(${clusters.map((c) => Number(c.id))}::bigint[])
    order by published_at`) as { cluster_id: string; source_name: string; kind: string; title: string; snippet: string; published_at: string }[];
  const byCluster = new Map<number, typeof items>();
  for (const it of items) {
    const k = Number(it.cluster_id);
    if (!byCluster.has(k)) byCluster.set(k, []);
    byCluster.get(k)!.push(it);
  }

  const cats = (d: Desk) => DESKS[d].categories.join(" | ");
  let done = 0;
  const n = PIPELINE.clustersPerLlmCall;
  for (let i = 0; i < clusters.length; i += n) {
    if (Date.now() - t0 > TIME_BUDGET_MS) break;
    const batch = clusters.slice(i, i + n);
    const prompt = batch
      .map((c) => {
        const its = (byCluster.get(Number(c.id)) ?? []).slice(-10);
        return (
          `=== STORY id=${c.id} desk=${c.desk} (allowed categories: ${cats(c.desk)})\n` +
          its.map((it) => `- [${it.kind === "x" ? "X post" : it.kind === "bluesky" ? "Bluesky" : "article"} · ${it.source_name}] ${it.title}${it.snippet && it.snippet !== it.title ? ` — ${truncate(it.snippet, 280)}` : ""}`).join("\n")
        );
      })
      .join("\n\n");
    try {
      const res = await generateJson<{ stories: Synth[] }>(
        "You are a wire-service editor writing neutral, factual briefs for SignalDesk. For each STORY, synthesise ALL its " +
          "source items into one brief. Rules: use ONLY facts present in the items; never invent numbers, names or quotes; " +
          "attribute contested claims (\"Iran says…\"); no hype. headline: <= 14 words, neutral, informative. summary: exactly " +
          "2 sentences. bullets: 2-3 short key facts not already in the summary. impact: ONE sentence — for desk=geo the " +
          "financial / institutional / market consequence (banks, sanctions compliance, oil, shipping, currencies), for " +
          "desk=tech why it matters to builders, companies or the AI field. Use an empty string if the items give no basis. " +
          "category: one of the allowed categories for that story's desk. importance: 1 (minor) to 5 (major global significance). " +
          TOPIC_RULES,
        prompt,
        {
          type: "OBJECT",
          properties: {
            stories: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  id: { type: "INTEGER" },
                  headline: { type: "STRING" },
                  summary: { type: "STRING" },
                  bullets: { type: "ARRAY", items: { type: "STRING" } },
                  impact: { type: "STRING" },
                  category: { type: "STRING" },
                  importance: { type: "INTEGER" },
                  topics: { type: "ARRAY", items: { type: "STRING" } },
                },
                required: ["id", "headline", "summary", "bullets", "impact", "category", "importance", "topics"],
              },
            },
          },
          required: ["stories"],
        },
        stats,
      );
      const valid = new Set(batch.map((b) => Number(b.id)));
      const rows = res.stories
        .filter((s) => valid.has(Number(s.id)))
        .map((s) => ({
          id: Number(s.id),
          headline: s.headline.trim(),
          summary: s.summary.trim(),
          bullets: (s.bullets ?? []).slice(0, 3),
          impact: (s.impact ?? "").trim(),
          category: s.category,
          importance: Math.max(1, Math.min(5, Math.round(s.importance || 2))),
          topics: normalizeTopics(s.topics),
        }));
      if (rows.length) {
        await sql.query(
          `update clusters c set headline = r.headline, summary = r.summary, bullets = r.bullets, impact = r.impact,
             category = r.category, importance = r.importance, needs_summary = false, summarized_at = now(),
             topics = r.topics, topics_tagged = true
           from jsonb_to_recordset($1::jsonb) as r(id bigint, headline text, summary text, bullets jsonb, impact text, category text, importance int, topics jsonb)
           where c.id = r.id`,
          [JSON.stringify(rows)],
        );
      }
      done += rows.length;
    } catch (e) {
      errors.push(`[summarize] ${(e as Error).message}`);
      if (/429|quota/i.test((e as Error).message)) break;
    }
  }
  return done;
}
