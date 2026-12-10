"use client";

// "For you" on the home page. Built only from what the reader explicitly chose (follows set via
// Follow buttons or /preferences) — never inferred from reading behaviour. Each story says which
// follow brought it here. Stories already opened (Recently viewed) are skipped. Top Stories and the
// rest of the page stay the same for everyone.

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFollows } from "@/components/nav/FollowButton";
import Icon from "@/components/nav/Icon";
import { useHydrated, useRecent } from "@/components/personal/hooks";
import { followHref, type Follow } from "@/lib/follow";
import type { Story } from "@/lib/queries";

type Group = { kind: string; key: string; stories: Story[] };
type Pick = { s: Story; because: Follow };

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
}

export default function FollowingStrip() {
  const hydrated = useHydrated();
  const follows = useFollows();
  const recent = useRecent();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const sig = JSON.stringify(follows.slice(0, 12).map((f) => ({ kind: f.kind, key: f.key })));

  useEffect(() => {
    if (sig === "[]") return;
    const ctrl = new AbortController();
    fetch(`/api/following?f=${encodeURIComponent(sig)}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : []))
      .then((g: Group[]) => setGroups(g))
      .catch(() => {});
    return () => ctrl.abort();
  }, [sig]);

  if (!hydrated) return null;

  if (!follows.length) {
    return (
      <aside className="mt-8 rounded-[4px] border border-dashed border-line px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px]">
        <span className="kicker text-accent-ink inline-flex items-center gap-1.5"><Icon name="star" size={14} /> For you</span>
        <span className="text-ink-2">Choose desks, countries and topics to get a personal selection here. Stored in this browser only.</span>
        <Link href="/preferences" className="ml-auto font-semibold text-accent-ink hover:underline">Set preferences →</Link>
      </aside>
    );
  }

  // Round-robin across follows so one busy follow cannot fill the list; skip already-read stories.
  const seen = new Set(recent.map((r) => r.id));
  const picks: Pick[] = [];
  if (groups) {
    const queues = groups.map((g) => ({ f: follows.find((f) => f.kind === g.kind && f.key === g.key), list: g.stories.filter((s) => !seen.has(s.id)) }));
    for (let round = 0; picks.length < 6 && round < 4; round++)
      for (const q of queues) {
        const s = q.list[round];
        if (q.f && s && !picks.some((p) => p.s.id === s.id) && picks.length < 6) picks.push({ s, because: q.f });
      }
  }

  return (
    <section aria-labelledby="for-you-h" className="mt-8 rounded-[4px] border border-line bg-card px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="for-you-h" className="kicker text-accent-ink inline-flex items-center gap-1.5 mr-1">
          <Icon name="star" size={14} /> For you
        </h2>
        <span className="text-[12px] text-muted">Based only on what you follow.</span>
        <span className="ml-auto flex gap-3 text-[13px]">
          <Link href="/preferences" className="text-muted hover:text-ink underline underline-offset-2">Edit</Link>
          <Link href="/following" className="font-semibold text-accent-ink hover:underline">Your feed →</Link>
        </span>
      </div>
      {!groups ? (
        <p className="mt-3 text-[13px] text-muted">Loading stories for {follows.length} follow{follows.length === 1 ? "" : "s"}…</p>
      ) : !picks.length ? (
        <p className="mt-3 text-[13px] text-muted">Nothing new in the last 3 days for what you follow.</p>
      ) : (
        <ul className="mt-3 grid gap-x-8 gap-y-3 md:grid-cols-2 lg:grid-cols-3">
          {picks.map(({ s, because }) => (
            <li key={s.id} className="min-w-0 border-t border-line pt-2.5">
              <p className="text-[11.5px] text-muted">
                Because you follow{" "}
                <Link href={followHref(because)} className="font-semibold text-ink-2 hover:underline">{because.label}</Link>
              </p>
              <Link href={`/story/${s.id}`} data-ev="open_story" data-story={s.id} data-from="for-you" className="hl mt-0.5 block font-serif text-[17px] leading-[1.25] font-semibold text-ink">
                {s.headline || s.fallback_title}
              </Link>
              <p className="mt-0.5 text-[12px] text-muted">
                {ago(s.last_item_at)} · <span className="font-mono">{s.source_count}</span> source{s.source_count === 1 ? "" : "s"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
