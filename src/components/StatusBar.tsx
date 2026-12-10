import type { SiteStatus } from "@/lib/queries";
import { minutesSince, timeAgo } from "@/lib/text";

export default function StatusBar({ st }: { st: SiteStatus }) {
  const mins = minutesSince(st.lastRunAt);
  const healthy = mins <= 20;
  return (
    <div className="text-xs sm:text-[13px] text-ink-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex items-center gap-2 font-medium">
        {healthy ? <span className="live-dot" aria-hidden /> : <span className="w-2 h-2 rounded-full bg-warn" aria-hidden />}
        {healthy ? "Live" : "Delayed"}
      </span>
      <span>Synced {st.lastRunAt ? timeAgo(st.lastRunAt) : "—"} · refreshes every 15 min</span>
      <span className="text-muted">
        Last 24h: <b className="text-ink">{st.items24h.toLocaleString()}</b> reports from {st.sources24h} sources →{" "}
        <b className="text-ink">{st.stories24h}</b> stories ({st.multi24h} multi-source)
      </span>
    </div>
  );
}
