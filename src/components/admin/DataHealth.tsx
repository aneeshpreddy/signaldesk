import { Panel, Stat } from "@/components/admin/Charts";
import RetryButton from "@/components/admin/RetryButton";
import type { ImageHealth } from "@/lib/images/health";
import type { MarketHealth } from "@/lib/market/health";
import { timeAgo } from "@/lib/text";

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");
const when = (iso: string | null) => (iso ? timeAgo(iso) : "never");

const STATUS_TONE: Record<string, string> = {
  ok: "text-ok",
  not_configured: "text-muted",
  rate_limited: "text-warn",
  auth: "text-bad",
  plan: "text-bad",
  error: "text-bad",
};

/** Image and market-data diagnostics for the admin console (credentials are never shown, only which are missing). */
export default function DataHealth({ img, mkt }: { img: ImageHealth; mkt: MarketHealth }) {
  const ageLabel = (m: number | null) => (m == null ? "—" : m < 90 ? `${m} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`);
  return (
    <>
      {/* ---------------- Images ---------------- */}
      <div className="mt-10 mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xs uppercase tracking-wider text-muted font-semibold">Image health · stories from the last {img.windowDays} days</h2>
        <RetryButton target="images" label="Retry failed images" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Stat label="Stories" value={img.total} sub={`${img.pending} not yet checked`} />
        <Stat label="Valid photos" value={img.valid} sub={`${pct(img.valid, img.total)} of stories`} tone={img.valid / Math.max(1, img.total) > 0.4 ? "ok" : "warn"} />
        <Stat label="No image metadata" value={img.missing} sub="no source carries an image" />
        <Stat label="Rejected" value={img.rejected} sub="logos, too small, site defaults" />
        <Stat label="Failed (retrying)" value={img.failed} sub="network errors, backoff" tone={img.failed ? "warn" : undefined} />
        <Stat label="Broken in browser" value={img.reports} sub={`${img.recheck} queued for re-check`} tone={img.recheck ? "warn" : undefined} />
        <Stat label="Fallbacks shown" value={img.stock + img.artwork} sub={`${img.stock} licensed photo · ${img.artwork} desk artwork`} />
        <Stat label="Repair runs (24h)" value={img.runs24h} sub={`${img.processed24h} stories · ${img.requests24h} requests`} />
      </div>
      <div className="mt-3 grid lg:grid-cols-3 gap-3">
        <Panel title="Where valid photos come from">
          <ul className="space-y-1 text-sm">
            {img.bySource.map((s) => (
              <li key={s.source} className="flex justify-between gap-3">
                <span>{({ rss: "Feed media (RSS)", og: "Article og:image", twitter: "Article twitter:image", jsonld: "Article JSON-LD", link: "Article image_src", bluesky: "Publisher link card (Bluesky)", x: "Photo on X post" } as Record<string, string>)[s.source] ?? s.source}</span>
                <span className="tabular-nums text-muted">{s.n}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">
            Last repair {when(img.lastRun?.at ?? null)}{img.lastRun ? ` (${img.lastRun.trigger}, ${img.lastRun.processed} checked)` : ""} · last success {when(img.lastSuccess)}
          </p>
          <p className="mt-1 text-xs text-muted">
            Licensed fallback: Pexels {img.providers.pexels ? "configured" : "not configured"} · Unsplash {img.providers.unsplash ? "configured" : "not configured"}
            {img.pool.length ? ` · pool ${img.pool.map((p) => `${p.provider} ${p.n}`).join(", ")}` : ""}
          </p>
        </Panel>
        <Panel title="Stories needing attention" className="lg:col-span-2">
          {img.recentProblems.length ? (
            <ul className="space-y-1.5 text-xs">
              {img.recentProblems.map((p) => (
                <li key={p.id} className="border-t border-line-2 pt-1.5 first:border-0 first:pt-0">
                  <a href={`/story/${p.id}`} className="font-medium text-ink hover:underline">{p.headline || `Story ${p.id}`}</a>{" "}
                  <span className={p.status === "failed" ? "text-warn" : "text-muted"}>· {p.status} · {p.attempts} attempt{p.attempts === 1 ? "" : "s"}{p.next ? ` · next ${new Date(p.next).toUTCString().slice(17, 22)} UTC` : ""}</span>
                  {p.error && <span className="block text-muted break-all">{p.error}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No failed or rejected images.</p>
          )}
        </Panel>
      </div>

      {/* ---------------- Market data ---------------- */}
      <div className="mt-10 mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xs uppercase tracking-wider text-muted font-semibold">Financial data health</h2>
        <RetryButton target="market" label="Refresh market data now" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Stat label="Providers configured" value={`${mkt.providers.filter((p) => p.configured).length}/${mkt.providers.length}`} sub={mkt.providers.filter((p) => !p.configured).map((p) => p.id).join(", ") || "all configured"} />
        <Stat label="Instruments" value={mkt.instruments.length} sub={`${mkt.instruments.filter((i) => i.provider).length} with an active source`} />
        {(["DELAYED", "END OF DAY", "STALE", "API ERROR", "SOURCE NOT CONFIGURED", "DATA UNAVAILABLE"] as const).map((s) => (
          <Stat key={s} label={s.toLowerCase().replace(/^./, (c) => c.toUpperCase())} value={mkt.byStatus[s] ?? 0} tone={(s === "STALE" || s === "API ERROR") && mkt.byStatus[s] ? "bad" : undefined} />
        ))}
      </div>
      <Panel title="Providers" className="mt-3">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted text-left">
              <tr>
                {["Provider", "Configured", "Instruments", "Last attempt", "Last success", "Latest response", "Time", "Failures", "Rate limited", "Calls today", "Refresh"].map((h) => (
                  <th key={h} className="py-1 pr-3 font-normal whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {mkt.providers.map((p) => (
                <tr key={p.id} className="border-t border-line-2 align-top">
                  <td className="py-1 pr-3 font-medium whitespace-nowrap">{p.id}</td>
                  <td className="pr-3">{p.configured ? "yes" : <span className="text-muted">no{p.missing.length ? ` — missing ${p.missing.join(", ")}` : ""}</span>}</td>
                  <td className="pr-3 tabular-nums">{p.instruments}</td>
                  <td className="pr-3 whitespace-nowrap">{when(p.lastAttempt)}</td>
                  <td className="pr-3 whitespace-nowrap">{when(p.lastSuccess)}</td>
                  <td className="pr-3 max-w-md">
                    <span className={STATUS_TONE[p.lastStatus ?? ""] ?? "text-muted"}>{p.lastStatus ?? "—"}</span>
                    {p.lastError && <span className="block text-muted break-all">{p.lastError}</span>}
                    {p.nextTry && <span className="block text-warn">backing off until {new Date(p.nextTry).toUTCString().slice(17, 22)} UTC</span>}
                  </td>
                  <td className="pr-3 tabular-nums">{p.lastMs != null ? `${p.lastMs} ms` : "—"}</td>
                  <td className="pr-3 tabular-nums">{p.failures}</td>
                  <td className="pr-3 tabular-nums">{p.rateLimited}</td>
                  <td className="pr-3 tabular-nums">{p.callsToday}</td>
                  <td className="pr-3 whitespace-nowrap">every {p.refreshMinutes} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Instruments · freshness" className="mt-3">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted text-left">
              <tr>{["Instrument", "Status", "Source", "Source time", "Data age", "Retrieved", "Note"].map((h) => <th key={h} className="py-1 pr-3 font-normal whitespace-nowrap">{h}</th>)}</tr>
            </thead>
            <tbody>
              {mkt.instruments.map((i) => (
                <tr key={i.id} className="border-t border-line-2">
                  <td className="py-1 pr-3 whitespace-nowrap">{i.name}</td>
                  <td className={`pr-3 whitespace-nowrap ${i.status === "STALE" || i.status === "API ERROR" ? "text-bad" : i.provider ? "" : "text-muted"}`}>{i.status}</td>
                  <td className="pr-3">{i.provider ?? "—"}</td>
                  <td className="pr-3 whitespace-nowrap tabular-nums">{i.asOf ? new Date(i.asOf).toUTCString().slice(5, 22) : "—"}</td>
                  <td className="pr-3 tabular-nums">{ageLabel(i.ageMinutes)}</td>
                  <td className="pr-3 whitespace-nowrap">{i.retrievedAt ? timeAgo(i.retrievedAt) : "—"}</td>
                  <td className="pr-3 text-muted">{i.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
