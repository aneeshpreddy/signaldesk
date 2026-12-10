"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import FollowButton, { useFollows } from "@/components/nav/FollowButton";
import { followHref, setFollow, type Follow } from "@/lib/follow";
import type { Story } from "@/lib/queries";

type Group = { kind: string; key: string; stories: Story[] };

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
}

export default function FollowingFeed({ suggested }: { suggested: Omit<Follow, "at">[] }) {
  const follows = useFollows();
  const [data, setData] = useState<Record<string, Story[]>>({});
  const sig = JSON.stringify(follows.map((f) => ({ kind: f.kind, key: f.key })));

  useEffect(() => {
    const list = JSON.parse(sig) as { kind: string; key: string }[];
    if (!list.length) return;
    const ctrl = new AbortController();
    fetch(`/api/following?f=${encodeURIComponent(sig)}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : []))
      .then((groups: Group[]) => setData(Object.fromEntries(groups.map((g) => [`${g.kind}:${g.key}`, g.stories]))))
      .catch(() => {});
    return () => ctrl.abort();
  }, [sig]);

  const notFollowed = suggested.filter((s) => !follows.some((f) => f.kind === s.kind && f.key === s.key));

  return (
    <>
      {follows.length === 0 ? (
        <div className="border border-dashed border-line px-6 py-10 text-center">
          <p className="font-serif text-[22px] text-ink">You are not following anything yet.</p>
          <p className="mt-2 text-[15px] text-muted">Start with a few of these, or use Follow on any desk, country or topic page.</p>
        </div>
      ) : (
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
          {follows.map((f) => {
            const stories = data[`${f.kind}:${f.key}`];
            return (
              <section key={`${f.kind}:${f.key}`} aria-label={f.label} className="min-w-0">
                <div className="flex items-center gap-3 border-t-2 border-rule pt-2.5 mb-3">
                  <Link href={followHref(f)} className="font-serif text-[20px] font-semibold text-ink hover:underline underline-offset-2 truncate">{f.label}</Link>
                  <span className="kicker text-muted">{f.kind === "node" ? "Section" : f.kind === "country" ? "Country" : "Topic"}</span>
                  <button type="button" onClick={() => setFollow(f, false)} className="ml-auto text-[12px] text-muted hover:text-ink underline underline-offset-2">
                    Unfollow
                  </button>
                </div>
                {!stories ? (
                  <p className="text-[13px] text-muted">Loading…</p>
                ) : stories.length === 0 ? (
                  <p className="text-[13px] text-muted">No stories in the last 3 days.</p>
                ) : (
                  <ul className="space-y-3">
                    {stories.map((s) => (
                      <li key={s.id}>
                        <Link href={`/story/${s.id}`} data-ev="open_story" data-story={s.id} data-from="following" className="hl font-serif text-[16px] leading-snug font-semibold text-ink">
                          {s.headline || s.fallback_title}
                        </Link>
                        <p className="text-[12px] text-muted mt-0.5">
                          <span className="font-mono">{s.source_count}</span> sources · {ago(s.last_item_at)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      {notFollowed.length > 0 && (
        <section aria-label="Suggested" className="mt-12">
          <h2 className="kicker text-[12px] text-ink tracking-[0.1em] border-t-2 border-rule pt-2 mb-3">Suggested to follow</h2>
          <ul className="flex flex-wrap gap-3">
            {notFollowed.map((s) => (
              <li key={`${s.kind}:${s.key}`} className="inline-flex items-center gap-2 rounded-full border border-line bg-card pl-3.5 pr-1 py-1">
                <Link href={followHref(s)} className="text-[14px] font-medium text-ink hover:underline">{s.label}</Link>
                <FollowButton kind={s.kind} id={s.key} label={s.label} size="sm" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
