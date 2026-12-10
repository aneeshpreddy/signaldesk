import Link from "next/link";
import { redirect } from "next/navigation";
import { Bars, Panel, RankList, Stat } from "@/components/admin/Charts";
import DataHealth from "@/components/admin/DataHealth";
import RunSyncButton from "@/components/admin/RunSyncButton";
import { getImageHealth } from "@/lib/images/health";
import { getMarketHealth } from "@/lib/market/health";
import {
  getBreakdowns, getIngestHealth, getOutbound, getOverview, getRecentEvents, getTopStories, getTraffic,
} from "@/lib/analytics";
import { isAdmin } from "@/lib/auth";
import { formatDuration, minutesSince, timeAgo } from "@/lib/text";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin — SignalDesk", robots: { index: false } };

const RANGES = { "24h": 24, "7d": 168, "30d": 720 } as const;
type Range = keyof typeof RANGES;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const EVENT_LABEL: Record<string, string> = {
  pageview: "viewed", open_story: "opened story", outbound: "clicked source", expand_sources: "expanded sources",
  search: "searched", filter: "filtered",
};

export default async function Admin({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  if (!(await isAdmin())) redirect("/admin/login");
  const sp = await searchParams;
  const range: Range = sp.range && sp.range in RANGES ? (sp.range as Range) : "24h";
  const hours = RANGES[range];

  const [ov, traffic, top, out, br, recent, ing, imgHealth, mktHealth] = await Promise.all([
    getOverview(hours), getTraffic(hours), getTopStories(hours), getOutbound(hours), getBreakdowns(hours),
    getRecentEvents(), getIngestHealth(), getImageHealth(), getMarketHealth(),
  ]);

  const last = ing.runs.find((r) => r.status !== "running" && r.status !== "skipped");
  const lastAge = minutesSince(last?.finishedAt);
  const health = lastAge <= 20 && last?.status !== "error" ? "ok" : lastAge <= 45 ? "warn" : "bad";
  const fmtTick = (t: string, i: number, n: number) => {
    const d = new Date(t);
    if (traffic.bucket === "day") return i % Math.ceil(n / 10) === 0 ? `${d.getUTCMonth() + 1}/${d.getUTCDate()}` : "";
    return i % Math.ceil(n / 8) === 0 ? `${String(d.getUTCHours()).padStart(2, "0")}h` : "";
  };
  const runsChrono = [...ing.runs].filter((r) => r.status !== "skipped").slice(0, 32).reverse();

  return (
    <main className="mx-auto max-w-7xl px-4 pt-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted">SignalDesk operator console</p>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">Analytics &amp; pipeline health</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-line overflow-hidden text-sm">
            {(Object.keys(RANGES) as Range[]).map((r) => (
              <Link key={r} href={`/admin?range=${r}`} className={`px-3 py-1.5 ${r === range ? "bg-ink text-paper" : "hover:bg-line-2"}`}>{r}</Link>
            ))}
          </div>
          <form action="/api/admin/logout" method="post">
            <button className="px-3 py-1.5 text-sm text-muted hover:text-ink">Log out</button>
          </form>
        </div>
      </div>

      {/* ---------------- Audience ---------------- */}
      <h2 className="mt-8 mb-3 text-xs uppercase tracking-wider text-muted font-semibold">Audience · last {range}</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Stat label="Active right now" value={ov.activeNow} sub="visitors, last 5 min" tone={ov.activeNow ? "ok" : undefined} />
        <Stat label="Unique visitors" value={ov.visitors} sub={`${ov.visitors7d} in 7d · ${ov.visitorsAll} all-time`} />
        <Stat label="Sessions" value={ov.sessions} sub={`${ov.pageviews} page views`} />
        <Stat label="Avg active time" value={formatDuration(ov.avgSessionMs)} sub="per session, tab visible" />
        <Stat label="Median active time" value={formatDuration(ov.medianSessionMs)} sub="per session" />
        <Stat label="New / returning" value={`${ov.newVisitors} / ${ov.returningVisitors}`} sub="visitors" />
        <Stat label="Bounce rate" value={pct(ov.bounceRate)} sub="1 page, <10s, no clicks" />
        <Stat label="Click-through to sources" value={pct(ov.outboundSessionRate)} sub={`${ov.outbound} outbound clicks`} />
      </div>

      <div className="mt-3 grid lg:grid-cols-3 gap-3">
        <Panel title={`Unique visitors per ${traffic.bucket} (UTC)`} className="lg:col-span-2">
          <Bars
            data={traffic.rows.map((r, i) => ({
              label: new Date(r.t).toUTCString().slice(5, 22),
              tick: fmtTick(r.t, i, traffic.rows.length),
              value: r.visitors,
              tip: `${new Date(r.t).toUTCString().slice(5, 22)} UTC — ${r.visitors} visitors, ${r.pageviews} page views`,
            }))}
            tableLabel="Visitors"
          />
        </Panel>
        <Panel title="Engagement funnel">
          <RankList
            rows={[
              { label: "Page views", n: ov.pageviews },
              { label: "Stories opened", n: ov.opens },
              { label: "Source lists expanded", n: ov.expands },
              { label: "Clicks out to sources", n: ov.outbound },
            ]}
          />
          <p className="mt-4 text-xs text-muted font-medium">Scroll depth (page views reaching)</p>
          <div className="mt-1 flex gap-2 text-sm">
            {[25, 50, 75, 100].map((m) => (
              <span key={m} className="flex-1 bg-line-2 rounded-md px-2 py-1 text-center tabular-nums">
                {m}%: {br.scroll.find((s) => Number(s.label) === m)?.n ?? 0}
              </span>
            ))}
          </div>
        </Panel>
      </div>

      {/* ---------------- Content ---------------- */}
      <h2 className="mt-8 mb-3 text-xs uppercase tracking-wider text-muted font-semibold">What people clicked</h2>
      <div className="grid lg:grid-cols-3 gap-3">
        <Panel title="Top stories" className="lg:col-span-2">
          {top.length === 0 ? (
            <p className="text-sm text-muted">No story interactions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted text-left">
                  <tr><th className="py-1 font-normal">Story</th><th className="font-normal text-right">Readers</th><th className="font-normal text-right">Opens</th><th className="font-normal text-right">Source clicks</th><th className="font-normal text-right">Read time</th></tr>
                </thead>
                <tbody>
                  {top.map((s) => (
                    <tr key={s.id} className="border-t border-line-2">
                      <td className="py-1.5 pr-3">
                        <Link href={`/story/${s.id}`} className="hover:underline line-clamp-1">{s.headline}</Link>
                        <span className="text-xs text-muted">{s.desk === "geo" ? "Geopolitics" : "AI & Tech"} · {s.sources} sources</span>
                      </td>
                      <td className="text-right tabular-nums">{s.readers}</td>
                      <td className="text-right tabular-nums">{s.opens + s.views}</td>
                      <td className="text-right tabular-nums">{s.outbound}</td>
                      <td className="text-right tabular-nums">{formatDuration(s.dwellMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="Outbound clicks by source type">
          <RankList rows={out.byKind.map((k) => ({ label: k.label === "x" ? "X posts" : k.label === "bluesky" ? "Bluesky posts" : "Publisher articles", n: k.n }))} empty="No outbound clicks yet" />
          <p className="mt-4 mb-2 text-xs text-muted font-medium">Top destination domains</p>
          <RankList rows={out.byDomain.map((d) => ({ label: d.label, n: d.n }))} empty="—" />
        </Panel>
        <Panel title="Pages & time on page">
          <RankList rows={br.pages.map((p) => ({ label: p.label, n: p.n, sub: `${formatDuration(p.ms)} total active` }))} />
        </Panel>
        <Panel title="Searches">
          <RankList rows={br.searches} empty="No searches yet" />
        </Panel>
        <Panel title="Filters used">
          <RankList rows={br.filters} empty="No filters used yet" />
        </Panel>
        <Panel title="Devices"><RankList rows={br.devices} /></Panel>
        <Panel title="Referrers (sessions)"><RankList rows={br.referrers} /></Panel>
        <Panel title="Countries (visitors)"><RankList rows={br.countries} /></Panel>
      </div>

      <Panel title="Live activity" className="mt-3">
        <ul className="text-sm divide-y divide-line-2">
          {recent.length === 0 && <li className="text-muted py-1">No events yet.</li>}
          {recent.map((e, i) => (
            <li key={i} className="py-1.5 flex gap-3">
              <span className="text-xs text-muted w-16 shrink-0 tabular-nums">{timeAgo(e.ts)}</span>
              <span className="text-xs text-muted w-24 shrink-0">#{e.visitor} · {e.device}{e.country ? ` · ${e.country}` : ""}</span>
              <span className="min-w-0 truncate">
                {EVENT_LABEL[e.type] ?? e.type}{" "}
                {e.type === "search" ? `“${e.query}”` : e.headline ? `“${e.headline}”` : e.path}
                {e.type === "outbound" && e.kind ? ` (${e.kind})` : ""}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      {/* ---------------- Pipeline ---------------- */}
      <div className="mt-10 mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xs uppercase tracking-wider text-muted font-semibold">Ingestion &amp; deduplication health</h2>
        <RunSyncButton />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Stat
          label="Pipeline status"
          value={health === "ok" ? "Healthy" : health === "warn" ? "Late" : "Stale"}
          sub={last?.finishedAt ? `last run ${timeAgo(last.finishedAt)} (${last.status})` : "no runs yet"}
          tone={health}
        />
        <Stat label="Runs (24h)" value={ing.runs24} sub={`${ing.failed24} failed · target 96`} />
        <Stat label="Reports ingested (24h)" value={ing.items24.toLocaleString()} sub={`${ing.relevantItems24} on-topic`} />
        <Stat label="Stories (24h)" value={ing.stories24} sub={`${ing.rejected24} off-topic clusters dropped`} />
        <Stat label="Dedup ratio" value={ing.stories24 ? `${(ing.relevantItems24 / ing.stories24).toFixed(1)}×` : "—"} sub="on-topic reports per story" />
        <Stat label="Multi-source stories" value={ing.multi24} sub={`largest: ${ing.biggest} sources`} />
        <Stat label="LLM calls (24h)" value={ing.llm24} sub="embeddings + generation" />
        <Stat label="Backlog" value={ing.pendingSummaries + ing.pendingTriage} sub={`${ing.pendingTriage} to triage · ${ing.pendingSummaries} to summarise`} tone={ing.pendingSummaries + ing.pendingTriage > 150 ? "warn" : undefined} />
      </div>

      <div className="mt-3 grid lg:grid-cols-3 gap-3">
        <Panel title="New reports per run (latest 32 runs)" className="lg:col-span-2">
          <Bars
            color="var(--tech)"
            data={runsChrono.map((r, i) => ({
              label: new Date(r.startedAt).toUTCString().slice(17, 22),
              tick: i % 4 === 0 ? new Date(r.startedAt).toUTCString().slice(17, 22) : "",
              value: r.newItems,
              tip: `${new Date(r.startedAt).toUTCString().slice(5, 22)} UTC · ${r.trigger} · ${r.status}\n${r.fetched} fetched → ${r.newItems} new → ${r.newClusters} new stories, ${r.merged} merged, ${r.summarized} summarised · ${formatDuration(r.durationMs)}`,
            }))}
            tableLabel="New reports"
          />
        </Panel>
        <Panel title="Reports by source (24h)">
          <div className="max-h-72 overflow-y-auto pr-1">
            <RankList color="var(--tech)" rows={ing.bySource.map((s) => ({ label: s.source, n: s.n, sub: s.kind }))} />
          </div>
        </Panel>
      </div>

      <Panel title="Run log" className="mt-3">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted text-left">
              <tr>
                {["Started (UTC)", "Trigger", "Status", "Fetched", "New", "New stories", "Merged", "Summarised", "LLM", "X", "Bluesky", "RSS", "Time", "Errors"].map((h) => (
                  <th key={h} className="py-1 pr-3 font-normal whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ing.runs.slice(0, 25).map((r) => {
                const c = r.connectors ?? {};
                const tone = r.status === "ok" ? "text-ok" : r.status === "partial" ? "text-warn" : r.status === "error" ? "text-bad" : "text-muted";
                return (
                  <tr key={r.id} className="border-t border-line-2 align-top">
                    <td className="py-1 pr-3 whitespace-nowrap tabular-nums">{new Date(r.startedAt).toUTCString().slice(5, 22)}</td>
                    <td className="pr-3">{r.trigger}</td>
                    <td className={`pr-3 font-medium ${tone}`}>{r.status}</td>
                    <td className="pr-3 tabular-nums">{r.fetched}</td>
                    <td className="pr-3 tabular-nums">{r.newItems}</td>
                    <td className="pr-3 tabular-nums">{r.newClusters}</td>
                    <td className="pr-3 tabular-nums">{r.merged}</td>
                    <td className="pr-3 tabular-nums">{r.summarized}</td>
                    <td className="pr-3 tabular-nums">{r.llmCalls}</td>
                    <td className="pr-3 tabular-nums" title={c.x?.note}>{c.x ? `${c.x.count ?? 0}${c.x.failed ? ` (${c.x.failed}✗)` : ""}` : "—"}</td>
                    <td className="pr-3 tabular-nums">{c.bluesky ? `${c.bluesky.count ?? 0}${c.bluesky.failed ? ` (${c.bluesky.failed}✗)` : ""}` : "—"}</td>
                    <td className="pr-3 tabular-nums">{c.rss ? `${c.rss.count ?? 0}${c.rss.failed ? ` (${c.rss.failed}✗)` : ""}` : "—"}</td>
                    <td className="pr-3 tabular-nums whitespace-nowrap">{formatDuration(r.durationMs)}</td>
                    <td className="max-w-md">
                      {r.errors.length ? (
                        <details>
                          <summary className="cursor-pointer text-warn">{r.errors.length} issue{r.errors.length > 1 ? "s" : ""}</summary>
                          <ul className="mt-1 space-y-0.5 text-muted break-all">{r.errors.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}</ul>
                        </details>
                      ) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <DataHealth img={imgHealth} mkt={mktHealth} />
    </main>
  );
}
