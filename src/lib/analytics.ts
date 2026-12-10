import { db } from "./db";

// All dashboard queries. Windows are parameterised in hours.

const num = (x: unknown) => Number(x ?? 0);

export async function getOverview(hours: number) {
  const [r] = await db()`
    with ev as (select * from events where ts > now() - make_interval(hours => ${hours})),
    sess as (
      select session_id,
        sum(value_ms) filter (where type = 'dwell') as active_ms,
        count(*) filter (where type = 'pageview') as pv,
        bool_or(type in ('open_story','outbound','expand_sources','search','filter')) as engaged,
        bool_or(type = 'outbound') as clicked_out
      from ev group by session_id
    )
    select
      (select count(distinct visitor_id) from ev) as visitors,
      (select count(distinct visitor_id) from events where ts > now() - interval '5 minutes') as active_now,
      (select count(distinct visitor_id) from events) as visitors_all,
      (select count(distinct visitor_id) from events where ts > now() - interval '7 days') as visitors_7d,
      (select count(*) from sess) as sessions,
      (select count(*) from ev where type = 'pageview') as pageviews,
      (select coalesce(avg(active_ms), 0) from sess) as avg_session_ms,
      (select coalesce(percentile_cont(0.5) within group (order by coalesce(active_ms, 0)), 0) from sess) as median_session_ms,
      (select count(*) from sess where pv <= 1 and not engaged and coalesce(active_ms, 0) < 10000) as bounces,
      (select count(*) from sess where clicked_out) as sessions_out,
      (select count(distinct visitor_id) from ev where is_new) as new_visitors,
      (select count(*) from ev where type = 'outbound') as outbound,
      (select count(*) from ev where type = 'open_story') as opens,
      (select count(*) from ev where type = 'expand_sources') as expands`;
  const sessions = num(r.sessions);
  return {
    visitors: num(r.visitors),
    activeNow: num(r.active_now),
    visitorsAll: num(r.visitors_all),
    visitors7d: num(r.visitors_7d),
    sessions,
    pageviews: num(r.pageviews),
    avgSessionMs: num(r.avg_session_ms),
    medianSessionMs: num(r.median_session_ms),
    bounceRate: sessions ? num(r.bounces) / sessions : 0,
    outboundSessionRate: sessions ? num(r.sessions_out) / sessions : 0,
    newVisitors: num(r.new_visitors),
    returningVisitors: Math.max(0, num(r.visitors) - num(r.new_visitors)),
    outbound: num(r.outbound),
    opens: num(r.opens),
    expands: num(r.expands),
  };
}

export async function getTraffic(hours: number) {
  const bucket = hours > 72 ? "day" : "hour";
  const rows = await db().query(
    `select date_trunc('${bucket}', g) as t,
       (select count(distinct visitor_id) from events e where e.ts >= g and e.ts < g + interval '1 ${bucket}') as visitors,
       (select count(*) from events e where e.type = 'pageview' and e.ts >= g and e.ts < g + interval '1 ${bucket}') as pageviews
     from generate_series(date_trunc('${bucket}', now() - make_interval(hours => $1)) + interval '1 ${bucket}', date_trunc('${bucket}', now()), interval '1 ${bucket}') g
     order by 1`,
    [hours],
  );
  return { bucket, rows: rows.map((r) => ({ t: String(r.t), visitors: num(r.visitors), pageviews: num(r.pageviews) })) };
}

export async function getTopStories(hours: number, limit = 12) {
  const rows = await db()`
    with ev as (select * from events where ts > now() - make_interval(hours => ${hours}) and story_id is not null)
    select c.id, coalesce(c.headline, (select title from items where cluster_id = c.id order by published_at limit 1)) as headline,
      c.desk, c.source_count,
      count(*) filter (where ev.type = 'open_story') as opens,
      count(*) filter (where ev.type = 'pageview') as views,
      count(*) filter (where ev.type = 'expand_sources') as expands,
      count(*) filter (where ev.type = 'outbound') as outbound,
      coalesce(sum(ev.value_ms) filter (where ev.type = 'dwell'), 0) as dwell_ms,
      count(distinct ev.visitor_id) as readers
    from ev join clusters c on c.id = ev.story_id
    group by c.id
    order by (count(*) filter (where ev.type in ('open_story','outbound','expand_sources'))) desc, readers desc
    limit ${limit}`;
  return rows.map((r) => ({
    id: num(r.id), headline: String(r.headline), desk: String(r.desk), sources: num(r.source_count),
    opens: num(r.opens), views: num(r.views), expands: num(r.expands), outbound: num(r.outbound),
    dwellMs: num(r.dwell_ms), readers: num(r.readers),
  }));
}

export async function getOutbound(hours: number) {
  const sql = db();
  const [byKind, byDomain] = await Promise.all([
    sql`select coalesce(target_kind, 'press') as kind, count(*) as n from events
        where type = 'outbound' and ts > now() - make_interval(hours => ${hours}) group by 1 order by 2 desc`,
    sql`select regexp_replace(substring(target_url from '://([^/]+)'), '^www\\.', '') as domain, count(*) as n from events
        where type = 'outbound' and ts > now() - make_interval(hours => ${hours}) group by 1 order by 2 desc limit 8`,
  ]);
  return {
    byKind: byKind.map((r) => ({ label: String(r.kind), n: num(r.n) })),
    byDomain: byDomain.map((r) => ({ label: String(r.domain), n: num(r.n) })),
  };
}

export async function getBreakdowns(hours: number) {
  const sql = db();
  const [devices, referrers, countries, searches, filters, scroll, pages] = await Promise.all([
    sql`select device as label, count(distinct visitor_id) as n from events where ts > now() - make_interval(hours => ${hours}) group by 1 order by 2 desc`,
    sql`select coalesce(nullif(regexp_replace(substring(referrer from '://([^/]+)'), '^www\\.', ''), ''), 'Direct') as label,
          count(distinct session_id) as n from events
        where type = 'pageview' and ts > now() - make_interval(hours => ${hours})
        group by 1 order by 2 desc limit 8`,
    sql`select coalesce(country, '??') as label, count(distinct visitor_id) as n from events where ts > now() - make_interval(hours => ${hours}) group by 1 order by 2 desc limit 8`,
    sql`select lower(query) as label, count(*) as n from events where type = 'search' and ts > now() - make_interval(hours => ${hours}) group by 1 order by 2 desc limit 10`,
    sql`select meta->>'value' as label, count(*) as n from events where type = 'filter' and ts > now() - make_interval(hours => ${hours}) group by 1 order by 2 desc limit 10`,
    sql`select scroll_pct as label, count(distinct session_id || path) as n from events where type = 'scroll' and ts > now() - make_interval(hours => ${hours}) group by 1 order by 1`,
    sql`select case when path like '/story/%' then '/story/:id' else split_part(path, '?', 1) end as label,
          count(*) filter (where type = 'pageview') as n,
          coalesce(sum(value_ms) filter (where type = 'dwell'), 0) as ms
        from events where ts > now() - make_interval(hours => ${hours}) group by 1 order by 2 desc limit 8`,
  ]);
  const m = (rows: Record<string, unknown>[]) => rows.map((r) => ({ label: String(r.label), n: num(r.n) }));
  return {
    devices: m(devices), referrers: m(referrers), countries: m(countries), searches: m(searches), filters: m(filters),
    scroll: m(scroll),
    pages: pages.map((r) => ({ label: String(r.label), n: num(r.n), ms: num(r.ms) })),
  };
}

export async function getRecentEvents(limit = 25) {
  const rows = await db()`
    select e.ts, e.type, e.path, e.target_kind, e.query, e.device, e.country, e.value_ms, left(e.visitor_id, 6) as visitor,
      e.target_url, c.headline
    from events e left join clusters c on c.id = e.story_id
    where e.type <> 'dwell' and e.type <> 'scroll'
    order by e.ts desc limit ${limit}`;
  return rows.map((r) => ({
    ts: String(r.ts), type: String(r.type), path: r.path as string | null, kind: r.target_kind as string | null,
    query: r.query as string | null, device: r.device as string | null, country: r.country as string | null,
    visitor: String(r.visitor), headline: r.headline as string | null, url: r.target_url as string | null,
  }));
}

// ----- Ingestion / dedup health -----

export async function getIngestHealth() {
  const sql = db();
  const [runs, [agg], [pending]] = await Promise.all([
    sql`select id, trigger, started_at, finished_at, status, fetched, new_items, new_clusters, merged, llm_calls, summarized,
          duration_ms, connectors, errors
        from ingest_runs order by started_at desc limit 40`,
    sql`select
          (select count(*) from items where fetched_at > now() - interval '24 hours') as items24,
          (select count(*) from items i join clusters c on c.id = i.cluster_id
             where i.fetched_at > now() - interval '24 hours' and c.relevant and c.triaged) as relevant_items24,
          (select count(*) from clusters where triaged and relevant and last_item_at > now() - interval '24 hours') as stories24,
          (select count(*) from clusters where triaged and not relevant and last_item_at > now() - interval '24 hours') as rejected24,
          (select count(*) from clusters where triaged and relevant and source_count >= 2 and last_item_at > now() - interval '24 hours') as multi24,
          (select coalesce(max(source_count), 0) from clusters where relevant and last_item_at > now() - interval '24 hours') as biggest,
          (select count(*) from ingest_runs where started_at > now() - interval '24 hours' and status in ('ok','partial')) as runs24,
          (select count(*) from ingest_runs where started_at > now() - interval '24 hours' and status = 'error') as failed24,
          (select coalesce(sum(llm_calls), 0) from ingest_runs where started_at > now() - interval '24 hours') as llm24`,
    sql`select count(*) filter (where needs_summary and relevant and triaged) as pending_summaries,
               count(*) filter (where not triaged and last_item_at > now() - interval '36 hours') as pending_triage
        from clusters`,
  ]);
  const bySource = await sql`
    select source_name, kind, count(*) as n from items where fetched_at > now() - interval '24 hours'
    group by 1, 2 order by 3 desc limit 40`;
  return {
    runs: runs.map((r) => ({
      id: num(r.id), trigger: String(r.trigger), startedAt: String(r.started_at), finishedAt: r.finished_at as string | null,
      status: String(r.status), fetched: num(r.fetched), newItems: num(r.new_items), newClusters: num(r.new_clusters),
      merged: num(r.merged), llmCalls: num(r.llm_calls), summarized: num(r.summarized), durationMs: num(r.duration_ms),
      connectors: r.connectors as Record<string, { count?: number; ok?: number; failed?: number; ms?: number; note?: string }>,
      errors: (r.errors as string[]) ?? [],
    })),
    items24: num(agg.items24),
    relevantItems24: num(agg.relevant_items24),
    stories24: num(agg.stories24),
    rejected24: num(agg.rejected24),
    multi24: num(agg.multi24),
    biggest: num(agg.biggest),
    runs24: num(agg.runs24),
    failed24: num(agg.failed24),
    llm24: num(agg.llm24),
    pendingSummaries: num(pending.pending_summaries),
    pendingTriage: num(pending.pending_triage),
    bySource: bySource.map((r) => ({ source: String(r.source_name), kind: String(r.kind), n: num(r.n) })),
  };
}
