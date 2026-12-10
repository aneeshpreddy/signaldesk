import { db } from "../db";
import { fallbackProviders } from "./fallback";

export interface ImageHealth {
  windowDays: number;
  total: number;
  valid: number;
  stock: number;
  artwork: number;
  missing: number;
  rejected: number;
  failed: number;
  recheck: number;
  pending: number;
  reports: number;
  bySource: { source: string; n: number }[];
  runs24h: number;
  processed24h: number;
  requests24h: number;
  lastRun: { at: string; trigger: string; processed: number; valid: number } | null;
  lastSuccess: string | null;
  recentProblems: { id: number; headline: string; status: string; attempts: number; error: string | null; next: string | null }[];
  providers: { pexels: boolean; unsplash: boolean };
  pool: { provider: string; n: number }[];
}

/** Image health over the stories the site currently shows (last 7 days). */
export async function getImageHealth(windowDays = 7): Promise<ImageHealth> {
  const sql = db();
  const [counts, bySource, runs, last, lastOk, problems, pool] = await Promise.all([
    sql`
      select count(*)::int total,
        count(*) filter (where image_status = 'valid')::int valid,
        count(*) filter (where image_status <> 'valid' and image_illustrative and image_url is not null)::int stock,
        count(*) filter (where coalesce(image_status, '') <> 'valid' and not (image_illustrative and image_url is not null))::int artwork,
        count(*) filter (where image_status = 'missing')::int missing,
        count(*) filter (where image_status = 'rejected')::int rejected,
        count(*) filter (where image_status = 'failed')::int failed,
        count(*) filter (where image_status = 'recheck')::int recheck,
        count(*) filter (where image_status is null)::int pending,
        coalesce(sum(image_reports), 0)::int reports
      from clusters where relevant and summarized_at is not null and merged_into is null
        and last_item_at > now() - make_interval(days => ${windowDays})`,
    sql`
      select image_source source, count(*)::int n from clusters
      where image_status = 'valid' and merged_into is null and last_item_at > now() - make_interval(days => ${windowDays})
      group by 1 order by 2 desc`,
    sql`
      select count(*)::int runs, coalesce(sum(processed), 0)::int processed, coalesce(sum(requests), 0)::int requests
      from image_runs where started_at > now() - interval '24 hours'`,
    sql`select finished_at, trigger, processed, valid from image_runs where finished_at is not null order by id desc limit 1`,
    sql`select max(finished_at) at from image_runs where finished_at is not null and valid > 0`,
    sql`
      select id, headline, image_status status, image_attempts attempts, image_error error, image_next_try next from clusters
      where image_status in ('failed', 'rejected', 'recheck') and merged_into is null
        and last_item_at > now() - make_interval(days => ${windowDays})
      order by importance desc, last_item_at desc limit 12`,
    sql`select provider, count(*)::int n from fallback_images group by 1`,
  ]);
  const c = counts[0] as Record<string, number>;
  const r = runs[0] as Record<string, number>;
  const l = last[0] as { finished_at: string; trigger: string; processed: number; valid: number } | undefined;
  return {
    windowDays,
    total: c.total, valid: c.valid, stock: c.stock, artwork: c.artwork, missing: c.missing, rejected: c.rejected,
    failed: c.failed, recheck: c.recheck, pending: c.pending, reports: c.reports,
    bySource: bySource as { source: string; n: number }[],
    runs24h: r.runs, processed24h: r.processed, requests24h: r.requests,
    lastRun: l ? { at: new Date(l.finished_at).toISOString(), trigger: l.trigger, processed: l.processed, valid: l.valid } : null,
    lastSuccess: lastOk[0]?.at ? new Date(lastOk[0].at as string).toISOString() : null,
    recentProblems: (problems as Record<string, unknown>[]).map((p) => ({
      id: Number(p.id), headline: String(p.headline ?? ""), status: String(p.status), attempts: Number(p.attempts),
      error: (p.error as string) ?? null, next: p.next ? new Date(p.next as string).toISOString() : null,
    })),
    providers: fallbackProviders(),
    pool: pool as { provider: string; n: number }[],
  };
}
