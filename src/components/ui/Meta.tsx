import Link from "next/link";
import { DESKS } from "@/lib/config";
import type { Story } from "@/lib/queries";
import { nodeById, nodeShort } from "@/lib/taxonomy";
import { timeAgo } from "@/lib/text";

/** Timestamp in mono; machine-readable via <time>. */
export function Ago({ iso, prefix = "" }: { iso: string | null; prefix?: string }) {
  if (!iso) return null;
  return (
    <time dateTime={iso} className="font-mono text-[12px] tabular-nums" title={new Date(iso).toUTCString()}>
      {prefix}
      {timeAgo(iso)}
    </time>
  );
}

export function StatusLabel({ s }: { s: Pick<Story, "is_breaking" | "is_developing"> }) {
  if (s.is_breaking)
    return (
      <span className="kicker inline-flex items-center gap-1 text-breaking">
        <span aria-hidden className="inline-block w-1.5 h-1.5 rounded-full bg-breaking" />
        Breaking
      </span>
    );
  if (s.is_developing) return <span className="kicker text-developing">Developing</span>;
  return null;
}

/** Category kicker + status label, used above every headline. Uses the story's taxonomy placement when classified. */
export function Kicker({ s, link = true }: { s: Story; link?: boolean }) {
  const node = nodeById(s.primary_node);
  const cat = node ? nodeShort(node) : s.category ?? DESKS[s.desk].short;
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <StatusLabel s={s} />
      {link && node ? (
        <Link href={`/${node.id}`} className="kicker text-accent-ink hover:underline underline-offset-2" data-ev="filter" data-value={`node:${node.id}`}>
          {cat}
        </Link>
      ) : link && s.category ? (
        <Link href={`/latest?cat=${encodeURIComponent(s.category)}`} className="kicker text-accent-ink hover:underline underline-offset-2" data-ev="filter" data-value={`cat:${s.category}`}>
          {cat}
        </Link>
      ) : (
        <span className="kicker text-accent-ink">{cat}</span>
      )}
    </div>
  );
}

/** "7 sources · Reuters, AP, BBC" — corroboration at a glance. */
export function SourceLine({ s, names = 3, className = "" }: { s: Story; names?: number; className?: string }) {
  const shown = s.source_names.slice(0, names);
  return (
    <p className={`text-[13px] text-muted ${className}`}>
      {s.source_count >= 2 ? (
        <span className="font-semibold text-ink-2">
          <span className="font-mono tabular-nums">{s.source_count}</span> sources
        </span>
      ) : (
        <span>Single source</span>
      )}
      {shown.length > 0 && <span> · {shown.join(", ")}{s.source_count > shown.length ? "…" : ""}</span>}
    </p>
  );
}

export function MetaRow({ s, className = "" }: { s: Story; className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted ${className}`}>
      <Ago iso={s.last_item_at} prefix="Updated " />
      <span aria-hidden>·</span>
      <span>
        <span className="font-mono tabular-nums">{s.source_count}</span> source{s.source_count === 1 ? "" : "s"}
      </span>
      {s.x_count > 0 && (
        <>
          <span aria-hidden>·</span>
          <span>
            <span className="font-mono tabular-nums">{s.x_count}</span> on X
          </span>
        </>
      )}
    </div>
  );
}

export const headlineOf = (s: Story) => s.headline || s.fallback_title;
export const summaryOf = (s: Story) => s.summary || s.fallback_snippet || "";
